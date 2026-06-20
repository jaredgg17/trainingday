/**
 * Logging estructurado (líneas JSON) + capa de reporte de errores opcional.
 *
 * El reporte externo (p. ej. Sentry) se activa SÓLO si `SENTRY_DSN` está
 * definido y se registró un reporter vía `setErrorReporter` (normalmente desde
 * instrumentation). Si no, sólo se hace logging estructurado: no se añade
 * ninguna dependencia y no rompe en local cuando no está configurado.
 */

type Level = 'info' | 'warn' | 'error';
export type LogMeta = Record<string, unknown>;

type ErrorReporter = (error: unknown, context: string, meta?: LogMeta) => void;

let externalReporter: ErrorReporter | null = null;

/** Registra un reporter externo (p. ej. Sentry.captureException envuelto). */
export function setErrorReporter(reporter: ErrorReporter | null): void {
  externalReporter = reporter;
}

function emit(level: Level, context: string, message: string, meta?: LogMeta): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    context,
    message,
    ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function logInfo(context: string, message: string, meta?: LogMeta): void {
  emit('info', context, message, meta);
}

export function logWarn(context: string, message: string, meta?: LogMeta): void {
  emit('warn', context, message, meta);
}

export function logError(context: string, error: unknown, meta?: LogMeta): void {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  emit('error', context, message, { ...meta, ...(stack ? { stack } : {}) });

  if (externalReporter && process.env.SENTRY_DSN) {
    try {
      externalReporter(error, context, meta);
    } catch {
      // El reporte de errores nunca debe tumbar la petición.
    }
  }
}
