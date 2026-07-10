'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import pool, { withTransaction } from '@/lib/db';
import { logError } from '@/lib/logger';
import { actionRateLimit, ACTION_RATE_LIMITS } from '@/lib/rate-limit';
import { sendPushToUser } from '@/lib/push-server';
import {
  LEAGUE_EMOJIS,
  DISPLAY_ID_RE,
  acceptFriendship,
  getFriendsData,
  getLeagueStandingsData,
  getPendingRequests,
  getReactionsReceivedToday,
  getTopGuidanceData,
} from '@/lib/league';
import { displayName } from '@/lib/user-display';
import type {
  Friend,
  FriendRequest,
  FriendReaction,
  LeagueEmoji,
  LeagueStanding,
  TopGuidance,
} from '@/types/dashboard';

async function getAuthenticatedUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error('No autorizado');
  return session.user.id;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ActionResult = { success: boolean; error?: string };

// ----------------------------------------------------------------------------
// Feature 4A-2 — Agregar amigos por código (display_id)
// ----------------------------------------------------------------------------

/** Envía una solicitud de amistad al dueño del código de 6 dígitos. */
export async function sendFriendRequestByCode(displayId: number): Promise<ActionResult> {
  try {
    const userId = await getAuthenticatedUserId();

    const rl = actionRateLimit('league:friend-request', userId, ACTION_RATE_LIMITS.friendRequest);
    if (rl) return { success: false, error: rl.error };

    const code = Math.trunc(Number(displayId));
    if (!Number.isFinite(code) || code < 100000 || code > 999999) {
      return { success: false, error: 'El código debe ser un número de 6 dígitos.' };
    }

    const target = await pool.query('SELECT id FROM users WHERE display_id = $1', [code]);
    const targetId = target.rows[0]?.id as string | undefined;
    if (!targetId) {
      return { success: false, error: 'No existe ningún atleta con ese código.' };
    }
    if (targetId === userId) {
      return { success: false, error: 'Ese es tu propio código. Compártelo con un amigo.' };
    }

    const existing = await pool.query(
      `SELECT status, requester_id FROM friendships
       WHERE (requester_id = $1 AND addressee_id = $2)
          OR (requester_id = $2 AND addressee_id = $1)
       LIMIT 1`,
      [userId, targetId]
    );
    const row = existing.rows[0];
    if (row) {
      if (row.status === 'accepted') {
        return { success: false, error: 'Ya son amigos.' };
      }
      if (row.requester_id === userId) {
        return { success: false, error: 'Ya le enviaste una solicitud. Espera su respuesta.' };
      }
      return {
        success: false,
        error: 'Esa persona ya te envió una solicitud. Acéptala en tus solicitudes pendientes.',
      };
    }

    // ON CONFLICT sin target: el índice único del par (idx_friendships_pair)
    // absorbe la carrera de dos solicitudes mutuas simultáneas.
    const inserted = await pool.query(
      `INSERT INTO friendships (requester_id, addressee_id, status, source)
       VALUES ($1, $2, 'pending', 'code')
       ON CONFLICT DO NOTHING`,
      [userId, targetId]
    );
    if ((inserted.rowCount ?? 0) === 0) {
      return { success: false, error: 'Ya existe una solicitud o amistad con esa persona.' };
    }

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('sendFriendRequestByCode', err);
    return { success: false, error: 'No se pudo enviar la solicitud. Intenta de nuevo.' };
  }
}

/** Acepta (status='accepted') o rechaza (borra) una solicitud entrante. */
export async function respondToFriendRequest(
  friendshipId: string,
  accept: boolean
): Promise<ActionResult> {
  try {
    const userId = await getAuthenticatedUserId();
    if (typeof friendshipId !== 'string' || !UUID_RE.test(friendshipId)) {
      return { success: false, error: 'Solicitud inválida.' };
    }

    if (accept) {
      // Aceptar en transacción: si la solicitud vino por link, ambos ganan
      // amuleto (recompensa viral pagada al aceptar, no al enviar).
      const accepted = await withTransaction((client) =>
        acceptFriendship(client, friendshipId, userId)
      );
      if (!accepted) return { success: false, error: 'No se encontró la solicitud.' };
    } else {
      const del = await pool.query(
        `DELETE FROM friendships
         WHERE id = $1 AND addressee_id = $2 AND status = 'pending'`,
        [friendshipId, userId]
      );
      if (del.rowCount === 0) return { success: false, error: 'No se encontró la solicitud.' };
    }

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('respondToFriendRequest', err);
    return { success: false, error: 'No se pudo responder la solicitud. Intenta de nuevo.' };
  }
}

/** Solicitudes entrantes pendientes del usuario autenticado. */
export async function listPendingRequests(): Promise<FriendRequest[]> {
  const userId = await getAuthenticatedUserId();
  return getPendingRequests(userId);
}

/** Amigos aceptados con su estado del día (feed de la Liga). */
export async function listFriends(): Promise<Friend[]> {
  const userId = await getAuthenticatedUserId();
  return getFriendsData(userId);
}

/**
 * Clasificación de la semana actual: yo + mis amigos aceptados, ordenados por
 * XP descendente. Se calcula al vuelo (sin cron), igual que el contrato semanal.
 */
export async function getLeagueStandings(): Promise<LeagueStanding[]> {
  const userId = await getAuthenticatedUserId();
  return getLeagueStandingsData(userId);
}

/**
 * Guía "cómo llegar/mantenerte en el Top 1": mi posición vs. el líder + los
 * tipos de XP que todavía puedo ganar hoy. Alimenta el banner de la Liga.
 */
export async function getTopGuidance(): Promise<TopGuidance> {
  const userId = await getAuthenticatedUserId();
  return getTopGuidanceData(userId);
}

// ----------------------------------------------------------------------------
// Feature 4A-3 — Conexión directa vía link de invitación (usuario con sesión)
// ----------------------------------------------------------------------------

/**
 * Envía una solicitud de amistad al dueño del código del link. Ya NO auto-acepta:
 * el dueño debe aceptarla (evita que alguien, adivinando el código de 6 dígitos,
 * se agregue y espíe la Liga de un usuario sin su consentimiento). El amuleto de
 * racha para ambos se otorga cuando el dueño acepta (ver `acceptFriendship`).
 * Excepción: si el dueño ya te había enviado una solicitud, llegar por su link es
 * tu consentimiento → se acepta al instante.
 */
export async function connectViaInviteCode(
  code: string
): Promise<ActionResult & { alreadyFriends?: boolean; requestSent?: boolean }> {
  try {
    const userId = await getAuthenticatedUserId();

    const rl = actionRateLimit('league:invite-connect', userId, ACTION_RATE_LIMITS.inviteConnect);
    if (rl) return { success: false, error: rl.error };

    if (typeof code !== 'string' || !DISPLAY_ID_RE.test(code)) {
      return { success: false, error: 'El link de invitación no es válido.' };
    }

    const inviter = await pool.query('SELECT id FROM users WHERE display_id = $1', [
      parseInt(code, 10),
    ]);
    const inviterId = inviter.rows[0]?.id as string | undefined;
    if (!inviterId) {
      return { success: false, error: 'Esta invitación ya no es válida.' };
    }
    if (inviterId === userId) {
      return { success: false, error: 'Este es tu propio link. Compártelo con un amigo.' };
    }

    const existing = await pool.query(
      `SELECT id, status, requester_id FROM friendships
       WHERE (requester_id = $1 AND addressee_id = $2)
          OR (requester_id = $2 AND addressee_id = $1)
       LIMIT 1`,
      [userId, inviterId]
    );
    const row = existing.rows[0];
    if (row) {
      if (row.status === 'accepted') return { success: true, alreadyFriends: true };
      // Ya mandaste tú una solicitud: idempotente, sigue pendiente.
      if (row.requester_id === userId) return { success: true, requestSent: true };
      // El dueño te envió una solicitud antes; llegar por su link es tu
      // consentimiento → acéptala (paga amuleto si su origen era invite_link).
      await withTransaction((client) => acceptFriendship(client, row.id, userId));
      revalidatePath('/dashboard');
      return { success: true, alreadyFriends: true };
    }

    // Solicitud 'pending' que el dueño del código debe aceptar. ON CONFLICT sin
    // target absorbe una carrera del par (devuelve requestSent igual).
    await pool.query(
      `INSERT INTO friendships (requester_id, addressee_id, status, source)
       VALUES ($1, $2, 'pending', 'invite_link')
       ON CONFLICT DO NOTHING`,
      [userId, inviterId]
    );

    revalidatePath('/dashboard');
    return { success: true, requestSent: true };
  } catch (err) {
    logError('connectViaInviteCode', err);
    return { success: false, error: 'No se pudo completar la conexión. Intenta de nuevo.' };
  }
}

// ----------------------------------------------------------------------------
// Feature 4A-4 — Reacciones rápidas
// ----------------------------------------------------------------------------

/**
 * Manda una "inyección de energía" a un amigo. Máximo 1 vez por emoji por día
 * por par (el UNIQUE de la tabla lo garantiza; repetir es un no-op silencioso).
 */
export async function sendReaction(toUserId: string, emoji: LeagueEmoji): Promise<ActionResult> {
  try {
    const userId = await getAuthenticatedUserId();

    const rl = actionRateLimit('league:reaction', userId, ACTION_RATE_LIMITS.reaction);
    if (rl) return { success: false, error: rl.error };

    if (typeof toUserId !== 'string' || !UUID_RE.test(toUserId)) {
      return { success: false, error: 'Destinatario inválido.' };
    }
    if (!LEAGUE_EMOJIS.includes(emoji)) {
      return { success: false, error: 'Reacción inválida.' };
    }

    const friendship = await pool.query(
      `SELECT 1 FROM friendships
       WHERE status = 'accepted'
         AND ((requester_id = $1 AND addressee_id = $2)
           OR (requester_id = $2 AND addressee_id = $1))`,
      [userId, toUserId]
    );
    if (friendship.rows.length === 0) {
      return { success: false, error: 'Solo puedes reaccionar a tus amigos.' };
    }

    const inserted = await pool.query(
      `INSERT INTO friend_reactions (from_user_id, to_user_id, emoji)
       VALUES ($1, $2, $3)
       ON CONFLICT (from_user_id, to_user_id, emoji, reaction_date) DO NOTHING`,
      [userId, toUserId, emoji]
    );

    if ((inserted.rowCount ?? 0) > 0) {
      const me = await pool.query(
        'SELECT name, first_name, last_name, email FROM users WHERE id = $1',
        [userId]
      );
      const row = me.rows[0] ?? {};
      const myName = displayName({
        firstName: row.first_name ?? null,
        lastName: row.last_name ?? null,
        name: row.name ?? null,
        email: row.email ?? null,
      });
      // Best-effort: sendPushToUser nunca lanza y no debe bloquear la reacción.
      await sendPushToUser(toUserId, {
        title: 'Training Day',
        body: `${myName} te mandó ${emoji}`,
        url: '/dashboard',
      });
    }

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('sendReaction', err);
    return { success: false, error: 'No se pudo enviar la reacción. Intenta de nuevo.' };
  }
}

/** Reacciones que recibí hoy (indicador en el dashboard). */
export async function listReactionsReceivedToday(): Promise<FriendReaction[]> {
  const userId = await getAuthenticatedUserId();
  return getReactionsReceivedToday(userId);
}

// ----------------------------------------------------------------------------
// Feature 4A-5 — Usar amuleto de racha
// ----------------------------------------------------------------------------

/**
 * Consume 1 amuleto para proteger la racha de HOY. Solo tiene sentido si hoy
 * no hay actividad real registrada; si ya la hay, se rechaza con mensaje claro.
 */
export async function useStreakFreeze(): Promise<ActionResult> {
  try {
    const userId = await getAuthenticatedUserId();

    const result = await withTransaction(async (client): Promise<ActionResult> => {
      const items = await client.query(
        'SELECT quantity FROM streak_freeze_items WHERE user_id = $1 FOR UPDATE',
        [userId]
      );
      if (Number(items.rows[0]?.quantity ?? 0) < 1) {
        return { success: false, error: 'No tienes amuletos disponibles.' };
      }

      const log = await client.query(
        `SELECT workout_completed, meals_completed, water_glasses
         FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
        [userId]
      );
      const today = log.rows[0];
      if (
        today &&
        (today.workout_completed ||
          Number(today.meals_completed) > 0 ||
          Number(today.water_glasses) > 0)
      ) {
        return { success: false, error: 'Ya tienes actividad hoy, no necesitas el amuleto.' };
      }

      const applied = await client.query(
        `INSERT INTO streak_freeze_applications (user_id, freeze_date)
         VALUES ($1, CURRENT_DATE)
         ON CONFLICT (user_id, freeze_date) DO NOTHING`,
        [userId]
      );
      if ((applied.rowCount ?? 0) === 0) {
        return { success: false, error: 'Ya aplicaste un amuleto hoy.' };
      }

      await client.query(
        `UPDATE streak_freeze_items
         SET quantity = quantity - 1, updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
      return { success: true };
    });

    if (result.success) revalidatePath('/dashboard');
    return result;
  } catch (err) {
    logError('useStreakFreeze', err);
    return { success: false, error: 'No se pudo usar el amuleto. Intenta de nuevo.' };
  }
}
