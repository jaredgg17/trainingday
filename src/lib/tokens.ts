import { randomBytes } from 'node:crypto';

/** Token aleatorio de alta entropía (64 hex chars). */
export function generateToken(): string {
  return randomBytes(32).toString('hex');
}

export function expiryFromNow(ms: number): Date {
  return new Date(Date.now() + ms);
}

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora
export const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
