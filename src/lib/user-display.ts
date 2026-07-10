import type { UserIdentity } from '@/types/dashboard';

/**
 * Lógica compartida de presentación del usuario (nombre, avatar, iniciales).
 * Mantiene una sola fuente de verdad para el saludo, el avatar del header y
 * la pantalla de Ajustes.
 */

/** Nombre completo (firstName + lastName) si hay algo configurado; si no, null. */
export function fullName(identity: Pick<UserIdentity, 'firstName' | 'lastName'>): string | null {
  const parts = [identity.firstName, identity.lastName].map((p) => p?.trim()).filter(Boolean);
  return parts.length ? parts.join(' ') : null;
}

/**
 * Nombre a mostrar con fallbacks: nombre real → `name` de Google → prefijo del
 * email → 'Atleta'. Úsalo cuando SIEMPRE quieras un texto no vacío.
 */
export function displayName(
  identity: Pick<UserIdentity, 'firstName' | 'lastName' | 'name' | 'email'>
): string {
  return fullName(identity) || identity.name?.trim() || identity.email?.split('@')[0] || 'Atleta';
}

/** Avatar efectivo: la foto subida tiene prioridad sobre la de Google. */
export function effectiveAvatar(identity: Pick<UserIdentity, 'avatarUrl' | 'image'>): string | null {
  return identity.avatarUrl || identity.image || null;
}

/** Iniciales para el avatar fallback: F. del nombre + F. del apellido (1–2 letras). */
export function avatarInitials(
  identity: Pick<UserIdentity, 'firstName' | 'lastName' | 'name' | 'email'>
): string {
  const first = identity.firstName?.trim();
  const last = identity.lastName?.trim();
  if (first || last) {
    return ((first?.[0] ?? '') + (last?.[0] ?? '')).toUpperCase() || '?';
  }
  return (displayName(identity).charAt(0) || '?').toUpperCase();
}
