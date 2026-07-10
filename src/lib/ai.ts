import { NextResponse } from 'next/server';
import groq, { GROQ_MODEL } from '@/lib/groq';
import { logError } from '@/lib/logger';
import type { ValidationResult } from '@/lib/plan-validation';

/**
 * Capa de llamadas a Groq con manejo de fallos:
 * - reintentos con backoff (configurados en el cliente, `maxRetries`)
 * - errores tipados con mensajes específicos según la causa
 * - reintento del prompt una vez si el plan no pasa la validación matemática
 */

export type AIErrorCode = 'timeout' | 'quota' | 'invalid_json' | 'empty' | 'validation' | 'unknown';

const STATUS_BY_CODE: Record<AIErrorCode, number> = {
  timeout: 504,
  quota: 429,
  invalid_json: 502,
  empty: 502,
  validation: 422,
  unknown: 502,
};

const MESSAGE_BY_CODE: Record<AIErrorCode, string> = {
  timeout: 'La IA tardó demasiado en responder. Inténtalo de nuevo en un momento.',
  quota: 'El servicio de IA está saturado ahora mismo. Espera unos segundos e inténtalo de nuevo.',
  invalid_json: 'La IA devolvió una respuesta con formato inesperado. Inténtalo de nuevo.',
  empty: 'La IA no devolvió ninguna respuesta. Inténtalo de nuevo.',
  validation: 'No pudimos generar un plan que cumpla las reglas de calorías y macros. Inténtalo de nuevo.',
  unknown: 'Ocurrió un error con la IA. Inténtalo de nuevo.',
};

export class AIError extends Error {
  readonly code: AIErrorCode;
  readonly status: number;
  constructor(code: AIErrorCode, message?: string) {
    super(message ?? MESSAGE_BY_CODE[code]);
    this.name = 'AIError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }
}

/** Traduce errores del SDK de Groq a un AIError con causa específica. */
export function mapGroqError(err: unknown): AIError {
  const e = err as { status?: number; name?: string };
  if (e?.name === 'APIConnectionTimeoutError' || e?.name === 'APIConnectionError') {
    return new AIError('timeout');
  }
  if (e?.status === 429) return new AIError('quota');
  if (typeof e?.status === 'number' && e.status >= 500) return new AIError('timeout');
  return new AIError('unknown');
}

interface GenerateOpts {
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
}

/** Una llamada a Groq que devuelve JSON parseado (o lanza AIError). */
export async function generateJSON(opts: GenerateOpts): Promise<unknown> {
  let raw: string | null | undefined;
  try {
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        { role: 'system', content: opts.system },
        { role: 'user', content: opts.user },
      ],
      response_format: { type: 'json_object' },
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 4096,
    });
    raw = completion.choices[0]?.message?.content;
  } catch (err) {
    // Log del error CRUDO de Groq (status + mensaje real: api key, max_tokens, etc.)
    logError('ai/groq', err);
    throw mapGroqError(err);
  }

  if (!raw) throw new AIError('empty');
  try {
    return JSON.parse(raw);
  } catch {
    throw new AIError('invalid_json');
  }
}

interface ValidatedPlanOpts<T> extends GenerateOpts {
  /** Valida estructura + matemática; sus errores alimentan el reintento. */
  validate: (raw: unknown) => ValidationResult<T>;
  /** Etiqueta para logs (p. ej. 'onboarding'). */
  context: string;
}

/**
 * Genera un plan y lo valida. Si la validación matemática falla, reintenta el
 * prompt UNA vez añadiendo los errores como corrección. Si sigue fallando,
 * lanza AIError('validation').
 */
export async function generateValidatedPlan<T>(opts: ValidatedPlanOpts<T>): Promise<T> {
  let lastErrors: string[] = [];

  for (let attempt = 0; attempt < 2; attempt++) {
    const user =
      attempt === 0
        ? opts.user
        : `${opts.user}\n\nIMPORTANTE — tu respuesta anterior NO cumplió estas validaciones. Corrígelas respetando EXACTAMENTE las reglas: las calorías de cada día deben sumar daily_calories y los macros deben ser coherentes con las calorías.\nErrores a corregir:\n- ${lastErrors.join('\n- ')}`;

    const raw = await generateJSON({
      system: opts.system,
      user,
      temperature: opts.temperature,
      maxTokens: opts.maxTokens,
    });
    const result = opts.validate(raw);
    if (result.success) return result.data;

    lastErrors = result.errors;
    logError(`ai/${opts.context}`, new Error('Plan no superó la validación matemática'), {
      attempt: attempt + 1,
      errors: result.errors,
    });
  }

  throw new AIError('validation');
}

/** Construye la respuesta HTTP apropiada para un error de IA. */
export function aiErrorResponse(context: string, err: unknown): NextResponse {
  if (err instanceof AIError) {
    if (err.code !== 'validation') logError(`ai/${context}`, err, { code: err.code });
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  logError(`ai/${context}`, err);
  return NextResponse.json(
    { error: 'Ocurrió un error inesperado. Inténtalo de nuevo.' },
    { status: 500 }
  );
}
