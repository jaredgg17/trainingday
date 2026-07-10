'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import pool, { withTransaction } from '@/lib/db';
import { logError } from '@/lib/logger';
import { XP_RULES, awardXpForToday, grantStreakFreeze } from '@/lib/league';
import {
  getRecoveryStatus as getRecoveryStatusData,
  isRestDayToday,
  mapChestReward,
  pickUnownedFrame,
  rollChestRewardType,
  rollChestXpAmount,
} from '@/lib/recovery';
import type { ChestReward, ProfileFrame, RecoveryStatus } from '@/types/dashboard';

async function getAuthenticatedUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error('No autorizado');
  return session.user.id;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Marca el reto de recuperación como completado HOY y otorga los +50 XP de
 * entrenamiento (mismo `xp_type='workout'` que un entreno real, cerrando el
 * hueco del día de descanso). Idempotente: completarlo dos veces no duplica XP.
 */
export async function completeRecoveryChallenge(): Promise<{
  success: boolean;
  alreadyDone: boolean;
  error?: string;
}> {
  try {
    const userId = await getAuthenticatedUserId();

    // El reto solo existe en día de descanso REAL (recalculado desde la rutina
    // activa; nunca se confía en el cliente).
    if (!(await isRestDayToday(pool, userId))) {
      return {
        success: false,
        alreadyDone: false,
        error: 'Este reto solo está disponible en tu día de descanso.',
      };
    }

    const inserted = await pool.query(
      `INSERT INTO recovery_challenge_completions (user_id, challenge_date)
       VALUES ($1, CURRENT_DATE)
       ON CONFLICT (user_id, challenge_date) DO NOTHING`,
      [userId]
    );
    const alreadyDone = (inserted.rowCount ?? 0) === 0;

    // Solo la primera vez del día otorga XP (el ON CONFLICT del evento también lo
    // protege, pero así evitamos la escritura redundante).
    if (!alreadyDone) {
      await awardXpForToday(pool, userId, 'workout', XP_RULES.workout);
    }

    revalidatePath('/dashboard');
    return { success: true, alreadyDone };
  } catch (err) {
    logError('completeRecoveryChallenge', err);
    return { success: false, alreadyDone: false, error: 'No se pudo completar el reto. Intenta de nuevo.' };
  }
}

/** Estado del reto de HOY (para el cliente). El RSC usa la versión de `lib/recovery`. */
export async function getRecoveryStatus(): Promise<RecoveryStatus> {
  const userId = await getAuthenticatedUserId();
  return getRecoveryStatusData(userId);
}

/**
 * Abre el cofre de descanso (una vez por día). Está gateado detrás del reto
 * completado. Toda la resolución del premio y sus efectos ocurren en una sola
 * transacción; si una apertura concurrente ganó la carrera (UNIQUE del día), no
 * se aplican efectos y se devuelve el premio ya guardado.
 */
export async function openDailyChest(): Promise<ChestReward> {
  const userId = await getAuthenticatedUserId();

  const reward = await withTransaction(async (client): Promise<ChestReward> => {
    // 1. Sin el reto completado hoy, el cofre NO se abre.
    const completion = await client.query(
      `SELECT 1 FROM recovery_challenge_completions
       WHERE user_id = $1 AND challenge_date = CURRENT_DATE`,
      [userId]
    );
    if (completion.rows.length === 0) {
      throw new Error('Debes completar el reto de recuperación antes de abrir el cofre.');
    }

    // 2. Si ya se abrió hoy, devuelve el resultado guardado (no re-tira los dados).
    const existing = await client.query(
      `SELECT reward_type, reward_detail FROM chest_openings
       WHERE user_id = $1 AND open_date = CURRENT_DATE`,
      [userId]
    );
    if (existing.rows[0]) {
      return mapChestReward(
        client,
        existing.rows[0].reward_type as string,
        (existing.rows[0].reward_detail as Record<string, unknown>) ?? {}
      );
    }

    // 3. Tira los dados y resuelve el premio.
    let rolled = rollChestRewardType();
    let rewardResult: ChestReward = { type: 'none' };
    let rewardDetail: Record<string, unknown> = {};

    // Un marco requiere que quede alguno sin desbloquear; si ya los tiene todos,
    // el cofre no falla: cae al premio de XP en su lugar.
    let frame: ProfileFrame | null = null;
    if (rolled === 'frame') {
      frame = await pickUnownedFrame(client, userId);
      if (!frame) rolled = 'xp';
    }

    if (rolled === 'xp') {
      const xpAmount = rollChestXpAmount();
      rewardResult = { type: 'xp', xpAmount };
      rewardDetail = { xpAmount };
    } else if (rolled === 'streak_freeze') {
      rewardResult = { type: 'streak_freeze' };
    } else if (rolled === 'frame' && frame) {
      rewardResult = { type: 'frame', frame };
      rewardDetail = { frameKey: frame.frameKey };
    }

    // 4. Reclama el slot del día de forma idempotente.
    const claim = await client.query(
      `INSERT INTO chest_openings (user_id, open_date, reward_type, reward_detail)
       VALUES ($1, CURRENT_DATE, $2, $3::jsonb)
       ON CONFLICT (user_id, open_date) DO NOTHING
       RETURNING id`,
      [userId, rolled, JSON.stringify(rewardDetail)]
    );
    if ((claim.rowCount ?? 0) === 0) {
      // Otra apertura concurrente ganó: devolvemos su premio, sin aplicar efectos.
      const saved = await client.query(
        `SELECT reward_type, reward_detail FROM chest_openings
         WHERE user_id = $1 AND open_date = CURRENT_DATE`,
        [userId]
      );
      return mapChestReward(
        client,
        saved.rows[0].reward_type as string,
        (saved.rows[0].reward_detail as Record<string, unknown>) ?? {}
      );
    }

    // 5. Ganamos el slot: aplica los efectos del premio en la MISMA transacción.
    if (rewardResult.type === 'xp') {
      await awardXpForToday(client, userId, 'chest_bonus', rewardResult.xpAmount ?? 0);
    } else if (rewardResult.type === 'streak_freeze') {
      await grantStreakFreeze(client, userId);
    } else if (rewardResult.type === 'frame' && frame) {
      await client.query(
        `INSERT INTO user_unlocked_frames (user_id, frame_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id, frame_id) DO NOTHING`,
        [userId, frame.id]
      );
    }

    return rewardResult;
  });

  revalidatePath('/dashboard');
  return reward;
}

/**
 * Equipa un marco de perfil (o lo quita con `null`). Valida que el marco esté
 * entre los que el usuario ya desbloqueó.
 */
export async function setActiveFrame(
  frameId: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    if (frameId === null) {
      await pool.query('UPDATE users SET active_frame_id = NULL, updated_at = NOW() WHERE id = $1', [
        userId,
      ]);
      revalidatePath('/dashboard');
      return { success: true };
    }

    if (typeof frameId !== 'string' || !UUID_RE.test(frameId)) {
      return { success: false, error: 'Marco inválido.' };
    }

    const owned = await pool.query(
      'SELECT 1 FROM user_unlocked_frames WHERE user_id = $1 AND frame_id = $2',
      [userId, frameId]
    );
    if (owned.rows.length === 0) {
      return { success: false, error: 'Aún no has desbloqueado ese marco.' };
    }

    await pool.query('UPDATE users SET active_frame_id = $2, updated_at = NOW() WHERE id = $1', [
      userId,
      frameId,
    ]);

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('setActiveFrame', err);
    return { success: false, error: 'No se pudo cambiar el marco. Intenta de nuevo.' };
  }
}
