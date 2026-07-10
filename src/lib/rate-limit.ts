import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Rate limiting en memoria (token bucket) — sin dependencias ni Redis.
 *
 * Adecuado para un único proceso/instancia (el despliegue actual: app + Postgres).
 * Limitaciones conocidas: el estado se reinicia en cada redeploy y NO se comparte
 * entre múltiples instancias. Si algún día se escala horizontalmente, migrar a
 * @upstash/ratelimit + Redis manteniendo la misma interfaz `enforceRateLimit`.
 */

interface Bucket {
  tokens: number;
  updatedAt: number;
}

declare global {
  var rateLimitBuckets: Map<string, Bucket> | undefined;
}

// Reusar el Map entre hot-reloads en desarrollo para no perder los contadores.
const buckets: Map<string, Bucket> = globalThis.rateLimitBuckets ?? new Map();
if (process.env.NODE_ENV !== 'production') {
  globalThis.rateLimitBuckets = buckets;
}

export interface RateLimitConfig {
  /** Máximo de solicitudes permitidas dentro de la ventana. */
  limit: number;
  /** Tamaño de la ventana en milisegundos. */
  windowMs: number;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

let lastSweep = Date.now();
const SWEEP_INTERVAL_MS = 60_000;

/**
 * Elimina buckets que ya se rellenaron por completo (equivalentes a "nuevos"),
 * evitando que el Map crezca sin límite con claves de un solo uso.
 */
function maybeSweep(now: number): void {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (now - bucket.updatedAt > SWEEP_INTERVAL_MS) buckets.delete(key);
  }
}

/** Algoritmo token bucket puro. Devuelve si se permite y cuánto esperar. */
export function rateLimit(key: string, { limit, windowMs }: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  maybeSweep(now);

  const refillPerMs = limit / windowMs;
  const existing = buckets.get(key);

  let tokens = limit;
  if (existing) {
    const elapsed = now - existing.updatedAt;
    tokens = Math.min(limit, existing.tokens + elapsed * refillPerMs);
  }

  let success = false;
  if (tokens >= 1) {
    tokens -= 1;
    success = true;
  }

  buckets.set(key, { tokens, updatedAt: now });

  const retryAfterSeconds = success ? 0 : Math.max(1, Math.ceil((1 - tokens) / refillPerMs / 1000));

  return {
    success,
    limit,
    remaining: Math.max(0, Math.floor(tokens)),
    retryAfterSeconds,
  };
}

/**
 * Rate limiting para Server Actions (no hay `NextRequest`). Se identifica por el
 * usuario ya autenticado — como el llamador siempre pasa por
 * `getAuthenticatedUserId()`, la clave por usuario acota directamente cuántas
 * veces por minuto una misma cuenta puede invocar la acción (frena enumeración
 * y spam vía `fetch` directo, no solo desde la UI).
 *
 * Devuelve `null` si la acción puede continuar, o un mensaje listo para el
 * `{ success: false, error }` de la acción si se excede el límite.
 *
 *   const rl = actionRateLimit('league:friend-request', userId, { limit: 10, windowMs: 60_000 });
 *   if (rl) return { success: false, error: rl.error };
 */
export function actionRateLimit(
  bucketName: string,
  userId: string,
  config: RateLimitConfig
): { error: string; retryAfterSeconds: number } | null {
  const result = rateLimit(`${bucketName}:user:${userId}`, config);
  if (result.success) return null;
  return {
    error: `Vas demasiado rápido. Espera ${result.retryAfterSeconds} s e intenta de nuevo.`,
    retryAfterSeconds: result.retryAfterSeconds,
  };
}

/** Identifica al cliente: por usuario autenticado si lo hay, si no por IP. */
export function clientIdentifier(req: NextRequest, userId?: string | null): string {
  if (userId) return `user:${userId}`;
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  return `ip:${ip}`;
}

/**
 * Aplica rate limiting a una solicitud. Devuelve una respuesta `429` lista para
 * retornar si se excede el límite, o `null` si la solicitud puede continuar.
 *
 *   const limited = enforceRateLimit(req, 'chat', { limit: 10, windowMs: 60_000, userId });
 *   if (limited) return limited;
 */
export function enforceRateLimit(
  req: NextRequest,
  bucketName: string,
  config: RateLimitConfig & { userId?: string | null }
): NextResponse | null {
  const key = `${bucketName}:${clientIdentifier(req, config.userId)}`;
  const result = rateLimit(key, config);
  if (result.success) return null;

  return NextResponse.json(
    {
      error: 'Has alcanzado el límite de solicitudes. Espera un momento e inténtalo de nuevo.',
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': String(result.remaining),
      },
    }
  );
}

// Presets por tipo de endpoint (ventana de 1 minuto salvo indicación).
export const RATE_LIMITS = {
  // Endpoints de IA (caros: protegen la cuota de Groq)
  onboarding: { limit: 5, windowMs: 60_000 },
  recalculate: { limit: 5, windowMs: 60_000 },
  swapMeal: { limit: 15, windowMs: 60_000 },
  chat: { limit: 15, windowMs: 60_000 },
  // Frase motivacional (barata: max_tokens 20, pero llama a Groq igual)
  motivationalQuote: { limit: 20, windowMs: 60_000 },
  // Lookup de productos (protege el servicio externo Open Food Facts)
  foodLookup: { limit: 30, windowMs: 60_000 },
  // Export de datos (GDPR): consulta pesada multi-tabla, por usuario.
  accountExport: { limit: 5, windowMs: 60_000 },
  // Auth (anti fuerza bruta / spam de registro), por IP
  register: { limit: 8, windowMs: 60_000 },
  forgotPassword: { limit: 5, windowMs: 60_000 },
  resetPassword: { limit: 10, windowMs: 60_000 },
  resendVerification: { limit: 3, windowMs: 60_000 },
} as const;

/**
 * Presets para Server Actions (ver `actionRateLimit`). Keyed por usuario. Los
 * de Liga frenan la enumeración del `display_id` de 6 dígitos y el spam de push;
 * los de escritura frenan el flood del catálogo compartido y de logs.
 */
export const ACTION_RATE_LIMITS = {
  friendRequest: { limit: 10, windowMs: 60_000 },
  inviteConnect: { limit: 10, windowMs: 60_000 },
  reaction: { limit: 30, windowMs: 60_000 },
  createFoodProduct: { limit: 20, windowMs: 60_000 },
  addFoodLog: { limit: 40, windowMs: 60_000 },
  avatarUpload: { limit: 10, windowMs: 60_000 },
} as const;
