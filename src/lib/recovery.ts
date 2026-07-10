/**
 * Capa de datos del Reto de Descanso (recuperación activa + cofre + marcos).
 *
 * Igual que `league.ts`: las funciones reciben el `userId` ya autenticado; la
 * autenticación la hacen los llamadores (RSC del dashboard o Server Actions).
 * Las que corren dentro de una transacción reciben el `PoolClient`.
 */

import type { Pool, PoolClient } from 'pg';
import pool from '@/lib/db';
import type { ChestReward, ProfileFrame, RecoveryStatus, WorkoutDay } from '@/types/dashboard';

const DAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

/** Ejecuta queries con el pool o con un client de transacción indistintamente. */
type QueryExecutor = Pool | PoolClient;

/**
 * Pesos del cofre de descanso. Exportados como constante para poder ajustarlos
 * sin buscar en el código. Suman 1.0.
 */
export const CHEST_WEIGHTS = { none: 0.5, xp: 0.2, streak_freeze: 0.2, frame: 0.1 } as const;

/**
 * Rango del XP del cofre (entero, inclusivo). Deliberadamente bajo: nunca puede
 * decidir por sí solo un empate real en la liga.
 */
export const CHEST_XP_MIN = 3;
export const CHEST_XP_MAX = 5;

export type ChestRewardType = keyof typeof CHEST_WEIGHTS;

interface ProfileFrameRow {
  id: string;
  frame_key: string;
  name: string;
  gradient_classes: string;
  rarity: string;
}

const FRAME_COLUMNS = 'id, frame_key, name, gradient_classes, rarity';

function mapFrameRow(row: ProfileFrameRow): ProfileFrame {
  return {
    id: row.id,
    frameKey: row.frame_key,
    name: row.name,
    gradientClasses: row.gradient_classes,
    rarity: (row.rarity as ProfileFrame['rarity']) ?? 'common',
  };
}

/**
 * Recalcula server-side si HOY es día de descanso según la rutina activa del
 * usuario. Misma condición que la UI (`!workout || exercises.length === 0`) —
 * nunca se confía en un flag que mande el cliente.
 */
export async function isRestDayToday(executor: QueryExecutor, userId: string): Promise<boolean> {
  const todayKey = DAYS_ES[new Date().getDay()];
  const { rows } = await executor.query(
    `SELECT routine_data FROM routines
     WHERE user_id = $1 AND is_active = true
     ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  const todayWorkout =
    (rows[0]?.routine_data as Record<string, WorkoutDay> | undefined)?.[todayKey] ?? null;
  return !todayWorkout || todayWorkout.exercises.length === 0;
}

/** Marcos que el usuario ya desbloqueó (para equiparlos en Ajustes). */
export async function getUnlockedFrames(userId: string): Promise<ProfileFrame[]> {
  const { rows } = await pool.query<ProfileFrameRow>(
    `SELECT pf.id, pf.frame_key, pf.name, pf.gradient_classes, pf.rarity
     FROM user_unlocked_frames uf
     JOIN profile_frames pf ON pf.id = uf.frame_id
     WHERE uf.user_id = $1
     ORDER BY uf.unlocked_at DESC`,
    [userId]
  );
  return rows.map(mapFrameRow);
}

/** Marco equipado actualmente (o null si no tiene ninguno). */
export async function getActiveFrame(userId: string): Promise<ProfileFrame | null> {
  const { rows } = await pool.query<ProfileFrameRow>(
    `SELECT pf.id, pf.frame_key, pf.name, pf.gradient_classes, pf.rarity
     FROM users u
     JOIN profile_frames pf ON pf.id = u.active_frame_id
     WHERE u.id = $1`,
    [userId]
  );
  return rows[0] ? mapFrameRow(rows[0]) : null;
}

/**
 * Elige al azar un marco que el usuario TODAVÍA no tenga. Devuelve null si ya
 * los tiene todos (el llamador cae al premio de XP en ese caso).
 */
export async function pickUnownedFrame(
  executor: QueryExecutor,
  userId: string
): Promise<ProfileFrame | null> {
  const { rows } = await executor.query<ProfileFrameRow>(
    `SELECT ${FRAME_COLUMNS} FROM profile_frames
     WHERE id NOT IN (SELECT frame_id FROM user_unlocked_frames WHERE user_id = $1)
     ORDER BY random() LIMIT 1`,
    [userId]
  );
  return rows[0] ? mapFrameRow(rows[0]) : null;
}

/** Recupera un marco por su `frame_key` (para reconstruir el premio guardado). */
export async function getFrameByKey(
  executor: QueryExecutor,
  frameKey: string
): Promise<ProfileFrame | null> {
  const { rows } = await executor.query<ProfileFrameRow>(
    `SELECT ${FRAME_COLUMNS} FROM profile_frames WHERE frame_key = $1`,
    [frameKey]
  );
  return rows[0] ? mapFrameRow(rows[0]) : null;
}

/** Reconstruye un `ChestReward` a partir de la fila guardada en chest_openings. */
export async function mapChestReward(
  executor: QueryExecutor,
  rewardType: string,
  rewardDetail: Record<string, unknown>
): Promise<ChestReward> {
  if (rewardType === 'xp') {
    return { type: 'xp', xpAmount: Number(rewardDetail.xpAmount ?? 0) };
  }
  if (rewardType === 'streak_freeze') {
    return { type: 'streak_freeze' };
  }
  if (rewardType === 'frame') {
    const frame = await getFrameByKey(executor, String(rewardDetail.frameKey ?? ''));
    return frame ? { type: 'frame', frame } : { type: 'none' };
  }
  return { type: 'none' };
}

/**
 * Estado del reto de HOY para la UI. `chestAvailableToday` requiere el reto
 * completado y que el cofre NO se haya abierto todavía; `chestResultToday`
 * devuelve el premio ya guardado para no perderlo al recargar la página.
 */
export async function getRecoveryStatus(userId: string): Promise<RecoveryStatus> {
  const [isRest, completionResult, openingResult] = await Promise.all([
    isRestDayToday(pool, userId),
    pool.query(
      `SELECT 1 FROM recovery_challenge_completions
       WHERE user_id = $1 AND challenge_date = CURRENT_DATE`,
      [userId]
    ),
    pool.query(
      `SELECT reward_type, reward_detail FROM chest_openings
       WHERE user_id = $1 AND open_date = CURRENT_DATE`,
      [userId]
    ),
  ]);

  const challengeCompletedToday = completionResult.rows.length > 0;
  const openingRow = openingResult.rows[0];
  const chestResultToday = openingRow
    ? await mapChestReward(
        pool,
        openingRow.reward_type as string,
        (openingRow.reward_detail as Record<string, unknown>) ?? {}
      )
    : null;

  return {
    isRestDay: isRest,
    challengeCompletedToday,
    chestAvailableToday: challengeCompletedToday && openingRow == null,
    chestResultToday,
  };
}

/** Tira los dados del cofre y devuelve el tipo de premio según CHEST_WEIGHTS. */
export function rollChestRewardType(rng: () => number = Math.random): ChestRewardType {
  const r = rng();
  let cumulative = 0;
  for (const type of Object.keys(CHEST_WEIGHTS) as ChestRewardType[]) {
    cumulative += CHEST_WEIGHTS[type];
    if (r < cumulative) return type;
  }
  return 'none';
}

/** Entero aleatorio en [CHEST_XP_MIN, CHEST_XP_MAX]. */
export function rollChestXpAmount(rng: () => number = Math.random): number {
  return CHEST_XP_MIN + Math.floor(rng() * (CHEST_XP_MAX - CHEST_XP_MIN + 1));
}
