'use server';

import { auth } from '@/auth';
import pool from '@/lib/db';

/**
 * Returns true if the authenticated user already completed onboarding
 * (i.e. has a row in user_profiles). Used right after sign-in to decide
 * between redirecting to /dashboard or continuing the onboarding wizard.
 */
export async function userHasProfile(): Promise<boolean> {
  const session = await auth();
  if (!session?.user?.id) return false;

  try {
    const result = await pool.query(
      'SELECT 1 FROM user_profiles WHERE user_id = $1 LIMIT 1',
      [session.user.id]
    );
    return result.rows.length > 0;
  } catch (err) {
    console.error('[userHasProfile]', err);
    // On DB error, fall back to onboarding — it re-checks before overwriting anything
    return false;
  }
}

/**
 * Versión enriquecida del gate de autenticación. Distingue tres situaciones que
 * `userHasProfile()` colapsaba en un único `false`:
 *   - `authenticated: false`            → `auth()` no ve sesión. Justo después de
 *                                          `signIn()` esto suele ser una CARRERA: la
 *                                          cookie aún no es visible para el server
 *                                          action. El cliente debe REINTENTAR, NUNCA
 *                                          mandar al formulario de onboarding.
 *   - `authenticated: true, hasProfile` → decisión real: dashboard vs. formulario.
 *
 * Ante error de BD devolvemos `authenticated: true, hasProfile: false` para no
 * bloquear: el onboarding re-verifica antes de sobrescribir cualquier dato.
 */
export async function getAuthState(): Promise<{ authenticated: boolean; hasProfile: boolean }> {
  const session = await auth();
  if (!session?.user?.id) return { authenticated: false, hasProfile: false };

  try {
    const result = await pool.query(
      'SELECT 1 FROM user_profiles WHERE user_id = $1 LIMIT 1',
      [session.user.id]
    );
    return { authenticated: true, hasProfile: result.rows.length > 0 };
  } catch (err) {
    console.error('[getAuthState]', err);
    return { authenticated: true, hasProfile: false };
  }
}
