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
  // Auth (anti fuerza bruta / spam de registro), por IP
  register: { limit: 8, windowMs: 60_000 },
  forgotPassword: { limit: 5, windowMs: 60_000 },
  resetPassword: { limit: 10, windowMs: 60_000 },
  resendVerification: { limit: 3, windowMs: 60_000 },
} as const;
