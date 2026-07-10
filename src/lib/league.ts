/**
 * Capa de datos de la Liga social (Fase 4A): amistades, feed de amigos,
 * reacciones y amuletos de racha.
 *
 * Estas funciones reciben el `userId` ya autenticado — la autenticación la
 * hacen los llamadores (RSC del dashboard, Server Actions o route handlers).
 * Las que escriben dentro de una transacción reciben el `PoolClient`.
 */

import type { Pool, PoolClient } from 'pg';
import pool from '@/lib/db';
import { computeStreak, getWeekStartDate, localYmd, type StreakRow } from '@/lib/dates';
import { displayName, effectiveAvatar } from '@/lib/user-display';
import { logError } from '@/lib/logger';
import { ringState, sumMacros, dayPlannedTotals } from '@/lib/food';
import { MEALS_DAY_THRESHOLD } from '@/lib/contracts';
import { XP_RULES, XP_ACTION_LABELS } from '@/lib/league-constants';
import type {
  DietDay,
  Friend,
  FriendRequest,
  FriendReaction,
  LeagueEmoji,
  LeagueStanding,
  MacroTotals,
  MealItem,
  MealSlot,
  TopActionItem,
  TopGuidance,
  WorkoutDay,
  XpEventType,
} from '@/types/dashboard';

export const LEAGUE_EMOJIS: LeagueEmoji[] = ['🔥', '💪', '⚡'];

/** Formato del código público de 6 dígitos (users.display_id). */
export const DISPLAY_ID_RE = /^\d{6}$/;

/** Nombre de la cookie httpOnly que guarda el código de invitación. */
export const INVITE_COOKIE = 'td_invite_code';

const DAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

interface PublicUserRow {
  id: string;
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  image: string | null;
  avatar_url: string | null;
  display_id: number | string | null;
}

function rowName(row: PublicUserRow): string {
  return displayName({
    firstName: row.first_name,
    lastName: row.last_name,
    name: row.name,
    email: row.email,
  });
}

function rowAvatar(row: PublicUserRow): string | null {
  return effectiveAvatar({ avatarUrl: row.avatar_url, image: row.image });
}

function toYmd(value: Date | string): string {
  return value instanceof Date
    ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
    : String(value).slice(0, 10);
}

// ----------------------------------------------------------------------------
// Perfil público del invitador (landing /invite/[code])
// ----------------------------------------------------------------------------

export interface InviterProfile {
  id: string;
  name: string;
  avatar: string | null;
  streak: number;
}

/** Datos públicos del dueño de un `display_id` (o null si no existe). */
export async function getInviterProfile(displayId: number): Promise<InviterProfile | null> {
  const userResult = await pool.query<PublicUserRow>(
    `SELECT id, name, first_name, last_name, email, image, avatar_url, display_id
     FROM users WHERE display_id = $1`,
    [displayId]
  );
  const row = userResult.rows[0];
  if (!row) return null;

  const [logs, freezes] = await Promise.all([
    pool.query(
      `SELECT log_date, workout_completed, meals_completed, water_glasses
       FROM daily_logs
       WHERE user_id = $1 AND log_date >= CURRENT_DATE - INTERVAL '90 days'`,
      [row.id]
    ),
    pool.query(
      `SELECT freeze_date FROM streak_freeze_applications
       WHERE user_id = $1 AND freeze_date >= CURRENT_DATE - INTERVAL '90 days'`,
      [row.id]
    ),
  ]);

  return {
    id: row.id,
    name: rowName(row),
    avatar: rowAvatar(row),
    streak: computeStreak(
      logs.rows as StreakRow[],
      new Date(),
      freezes.rows.map((r) => r.freeze_date as Date | string)
    ),
  };
}

// ----------------------------------------------------------------------------
// Amigos y solicitudes
// ----------------------------------------------------------------------------

/**
 * Amigos aceptados (ambas direcciones) con su estado del día para el feed:
 * racha, focus de la rutina de hoy, si ya entrenó y qué reacciones ya le mandé.
 */
export async function getFriendsData(userId: string): Promise<Friend[]> {
  const friendsResult = await pool.query<PublicUserRow & { friendship_id: string }>(
    `SELECT f.id AS friendship_id,
            u.id, u.name, u.first_name, u.last_name, u.email, u.image, u.avatar_url, u.display_id
     FROM friendships f
     JOIN users u
       ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
     WHERE (f.requester_id = $1 OR f.addressee_id = $1) AND f.status = 'accepted'
     ORDER BY f.responded_at DESC NULLS LAST, f.created_at DESC`,
    [userId]
  );
  if (friendsResult.rows.length === 0) return [];

  // Dedupe defensivo por si existieran filas en ambas direcciones para un par.
  const uniqueRows = new Map<string, PublicUserRow & { friendship_id: string }>();
  for (const row of friendsResult.rows) {
    if (!uniqueRows.has(row.id)) uniqueRows.set(row.id, row);
  }
  const friendIds = [...uniqueRows.keys()];

  const [logsResult, freezesResult, routinesResult, sentResult] = await Promise.all([
    pool.query(
      `SELECT user_id, log_date, workout_completed, meals_completed, water_glasses
       FROM daily_logs
       WHERE user_id = ANY($1) AND log_date >= CURRENT_DATE - INTERVAL '90 days'`,
      [friendIds]
    ),
    pool.query(
      `SELECT user_id, freeze_date FROM streak_freeze_applications
       WHERE user_id = ANY($1) AND freeze_date >= CURRENT_DATE - INTERVAL '90 days'`,
      [friendIds]
    ),
    pool.query(
      `SELECT DISTINCT ON (user_id) user_id, routine_data
       FROM routines
       WHERE user_id = ANY($1) AND is_active = true
       ORDER BY user_id, created_at DESC`,
      [friendIds]
    ),
    pool.query(
      `SELECT to_user_id, emoji FROM friend_reactions
       WHERE from_user_id = $1 AND to_user_id = ANY($2) AND reaction_date = CURRENT_DATE`,
      [userId, friendIds]
    ),
  ]);

  const logsByUser = new Map<string, StreakRow[]>();
  const todayYmd = toYmd(new Date());
  const trainedToday = new Set<string>();
  for (const r of logsResult.rows) {
    const list = logsByUser.get(r.user_id) ?? [];
    list.push(r as StreakRow);
    logsByUser.set(r.user_id, list);
    if (r.workout_completed && toYmd(r.log_date) === todayYmd) trainedToday.add(r.user_id);
  }

  const freezesByUser = new Map<string, Array<Date | string>>();
  for (const r of freezesResult.rows) {
    const list = freezesByUser.get(r.user_id) ?? [];
    list.push(r.freeze_date);
    freezesByUser.set(r.user_id, list);
  }

  const todayKey = DAYS_ES[new Date().getDay()];
  const routineByUser = new Map<string, WorkoutDay | null>();
  for (const r of routinesResult.rows) {
    const data = r.routine_data as Record<string, WorkoutDay> | null;
    routineByUser.set(r.user_id, data?.[todayKey] ?? null);
  }

  const sentByUser = new Map<string, LeagueEmoji[]>();
  for (const r of sentResult.rows) {
    const list = sentByUser.get(r.to_user_id) ?? [];
    if (LEAGUE_EMOJIS.includes(r.emoji as LeagueEmoji)) list.push(r.emoji as LeagueEmoji);
    sentByUser.set(r.to_user_id, list);
  }

  return [...uniqueRows.values()].map((row) => {
    const todayWorkout = routineByUser.get(row.id) ?? null;
    const isRestDay = !todayWorkout || todayWorkout.exercises.length === 0;
    return {
      userId: row.id,
      friendshipId: row.friendship_id,
      name: rowName(row),
      avatar: rowAvatar(row),
      displayId: row.display_id != null ? Number(row.display_id) : null,
      streak: computeStreak(
        logsByUser.get(row.id) ?? [],
        new Date(),
        freezesByUser.get(row.id) ?? []
      ),
      todayFocus: todayWorkout?.focus ?? null,
      isRestDay,
      trainedToday: trainedToday.has(row.id),
      reactionsSentToday: sentByUser.get(row.id) ?? [],
    };
  });
}

/** Solicitudes entrantes pendientes (yo soy el addressee). */
export async function getPendingRequests(userId: string): Promise<FriendRequest[]> {
  const { rows } = await pool.query<PublicUserRow & { friendship_id: string; created_at: Date }>(
    `SELECT f.id AS friendship_id, f.created_at,
            u.id, u.name, u.first_name, u.last_name, u.email, u.image, u.avatar_url, u.display_id
     FROM friendships f
     JOIN users u ON u.id = f.requester_id
     WHERE f.addressee_id = $1 AND f.status = 'pending'
     ORDER BY f.created_at DESC`,
    [userId]
  );
  return rows.map((row) => ({
    friendshipId: row.friendship_id,
    fromName: rowName(row),
    fromAvatar: rowAvatar(row),
    fromDisplayId: row.display_id != null ? Number(row.display_id) : null,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

/** Reacciones que ME mandaron hoy ("3 amigos te mandaron ánimo hoy"). */
export async function getReactionsReceivedToday(userId: string): Promise<FriendReaction[]> {
  const { rows } = await pool.query(
    `SELECT r.id, r.emoji,
            u.name, u.first_name, u.last_name, u.email, u.image, u.avatar_url, u.display_id, u.id AS user_id
     FROM friend_reactions r
     JOIN users u ON u.id = r.from_user_id
     WHERE r.to_user_id = $1 AND r.reaction_date = CURRENT_DATE
     ORDER BY r.created_at DESC`,
    [userId]
  );
  return rows
    .filter((r) => LEAGUE_EMOJIS.includes(r.emoji as LeagueEmoji))
    .map((r) => ({
      id: r.id as string,
      fromName: rowName({ ...r, id: r.user_id } as PublicUserRow),
      emoji: r.emoji as LeagueEmoji,
    }));
}

// ----------------------------------------------------------------------------
// Amuletos de racha (freeze)
// ----------------------------------------------------------------------------

export interface StreakFreezeState {
  freezeQuantity: number;
  hasActivityToday: boolean;
  freezeAppliedToday: boolean;
}

/** Estado del amuleto para la UI: inventario y si hoy aplica usarlo. */
export async function getStreakFreezeState(userId: string): Promise<StreakFreezeState> {
  const [itemsResult, logResult, appliedResult] = await Promise.all([
    pool.query('SELECT quantity FROM streak_freeze_items WHERE user_id = $1', [userId]),
    pool.query(
      `SELECT workout_completed, meals_completed, water_glasses
       FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
      [userId]
    ),
    pool.query(
      'SELECT 1 FROM streak_freeze_applications WHERE user_id = $1 AND freeze_date = CURRENT_DATE',
      [userId]
    ),
  ]);

  const log = logResult.rows[0];
  return {
    freezeQuantity: Number(itemsResult.rows[0]?.quantity ?? 0),
    hasActivityToday: Boolean(
      log && (log.workout_completed || Number(log.meals_completed) > 0 || Number(log.water_glasses) > 0)
    ),
    freezeAppliedToday: appliedResult.rows.length > 0,
  };
}

/** +1 amuleto para `userId`, dentro de la transacción del llamador. */
export async function grantStreakFreeze(client: PoolClient, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO streak_freeze_items (user_id, quantity)
     VALUES ($1, 1)
     ON CONFLICT (user_id) DO UPDATE
       SET quantity = streak_freeze_items.quantity + 1, updated_at = NOW()`,
    [userId]
  );
}

// ----------------------------------------------------------------------------
// Conexión de amistad (link de invitación)
// ----------------------------------------------------------------------------

/**
 * Crea la amistad requester → addressee ya aceptada (aceptar el link es el
 * consentimiento). Devuelve true SOLO si se creó una conexión nueva:
 *  - si ya eran amigos → false;
 *  - si había una solicitud pendiente entre ambos (en cualquier dirección), se
 *    acepta esa fila conservando su `source` original y devuelve false — así
 *    una solicitud por código nunca se convierte en recompensa del link.
 */
export async function connectFriendship(
  client: PoolClient,
  requesterId: string,
  addresseeId: string,
  source: 'code' | 'invite_link'
): Promise<boolean> {
  if (requesterId === addresseeId) return false;

  const existing = await client.query(
    `SELECT id, status FROM friendships
     WHERE (requester_id = $1 AND addressee_id = $2)
        OR (requester_id = $2 AND addressee_id = $1)
     LIMIT 1`,
    [requesterId, addresseeId]
  );
  const row = existing.rows[0];
  if (row) {
    if (row.status === 'pending') {
      await client.query(
        `UPDATE friendships SET status = 'accepted', responded_at = NOW() WHERE id = $1`,
        [row.id]
      );
    }
    return false;
  }

  // ON CONFLICT sin target: cubre también el índice único del PAR
  // (idx_friendships_pair), así una carrera en dirección inversa devuelve
  // rowCount 0 en vez de duplicar la amistad (y con ella los amuletos).
  const inserted = await client.query(
    `INSERT INTO friendships (requester_id, addressee_id, status, source, responded_at)
     VALUES ($1, $2, 'accepted', $3, NOW())
     ON CONFLICT DO NOTHING`,
    [requesterId, addresseeId, source]
  );
  return (inserted.rowCount ?? 0) > 0;
}

/**
 * Acepta una solicitud 'pending' (por id, validando que `addresseeId` sea su
 * destinatario) y, si su origen es un link de invitación, otorga 1 amuleto a
 * ambas partes — la recompensa viral ahora se paga al ACEPTAR, no al enviar la
 * solicitud (así conectar por link nunca agrega a nadie sin su consentimiento).
 * Idempotente por el `status = 'pending'` del WHERE. Corre en la transacción del
 * llamador. Devuelve true si pasó de pending → accepted.
 */
export async function acceptFriendship(
  client: PoolClient,
  friendshipId: string,
  addresseeId: string
): Promise<boolean> {
  const res = await client.query<{ requester_id: string; source: string }>(
    `UPDATE friendships SET status = 'accepted', responded_at = NOW()
     WHERE id = $1 AND addressee_id = $2 AND status = 'pending'
     RETURNING requester_id, source`,
    [friendshipId, addresseeId]
  );
  const row = res.rows[0];
  if (!row) return false;
  if (row.source === 'invite_link') {
    await grantStreakFreeze(client, row.requester_id);
    await grantStreakFreeze(client, addresseeId);
  }
  return true;
}

// ----------------------------------------------------------------------------
// Fase 4B — XP semanal y clasificación
// ----------------------------------------------------------------------------

// XP_RULES y XP_ACTION_LABELS viven en '@/lib/league-constants' (client-safe, sin
// dependencias de BD) y se re-exportan aquí para no romper los imports existentes
// que apuntan a '@/lib/league'.
export { XP_RULES, XP_ACTION_LABELS };

/** Ejecuta queries con el pool o con un client de transacción indistintamente. */
type QueryExecutor = Pool | PoolClient;

/**
 * Cerrar el anillo de XP de macros NO es `ringState === 'ok'` (ese estado
 * significa "vas por debajo del 85%", no "completaste"). Significa:
 *   - completaste tus comidas del día (mealsCompleted >= MEALS_DAY_THRESHOLD), Y
 *   - ninguno de los 3 macros (proteína/carbos/grasa) terminó en estado 'over'.
 * Función pura: no toca BD ni red.
 */
export function earnedMacroXp(
  consumed: MacroTotals,
  target: MacroTotals,
  mealsCompleted: number
): boolean {
  if (mealsCompleted < MEALS_DAY_THRESHOLD) return false;
  return (
    ringState(consumed.protein_g, target.protein_g) !== 'over' &&
    ringState(consumed.carbs_g, target.carbs_g) !== 'over' &&
    ringState(consumed.fat_g, target.fat_g) !== 'over'
  );
}

// Heurística anti-"speedrun": si el usuario cierra varias metas del día casi
// instantáneamente desde que empezó a registrar actividad, deja de otorgar XP
// competitivo (el dato base ya se guardó igual). Un solo chokepoint protege los
// 4 tipos de XP (workout, macros, water, streak_bonus).
const SPEEDRUN_WINDOW_MINUTES = 3;
const SPEEDRUN_MIN_TYPES_TO_FLAG = 2;

/**
 * Inserta un evento de XP para HOY de forma idempotente. El UNIQUE
 * (user_id, event_date, xp_type) + ON CONFLICT DO NOTHING garantiza que cada
 * tipo cuenta una sola vez por día (recargar o reintentar nunca duplica puntos).
 * Best-effort: nunca lanza — otorgar XP no debe romper la mutación que lo dispara.
 *
 * Devuelve `{ awarded }`: true solo si se insertó un evento nuevo. `reason: 'too_fast'`
 * indica que la heurística anti-speedrun bloqueó el XP de este día.
 */
export async function awardXpForToday(
  executor: QueryExecutor,
  userId: string,
  xpType: XpEventType,
  amount: number
): Promise<{ awarded: boolean; reason?: 'too_fast' }> {
  try {
    const now = new Date();
    const today = localYmd(now);

    const [dayRow, countRow] = await Promise.all([
      executor.query<{ day_started_at: Date | null }>(
        `SELECT day_started_at FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
        [userId]
      ),
      executor.query<{ count: string }>(
        `SELECT COUNT(DISTINCT xp_type) AS count FROM weekly_xp_events WHERE user_id = $1 AND event_date = $2`,
        [userId, today]
      ),
    ]);

    const dayStartedAt = dayRow.rows[0]?.day_started_at;
    const typesSoFar = Number(countRow.rows[0]?.count ?? 0);

    // Si ya se ganaron 2+ tipos de XP hoy Y el primer registro de actividad del
    // día fue hace menos de 3 minutos, esto huele a "hacer todo de golpe" →
    // no se otorga más XP de Liga hoy (el dato base ya se guardó igual).
    if (dayStartedAt && typesSoFar >= SPEEDRUN_MIN_TYPES_TO_FLAG) {
      const elapsedMs = now.getTime() - new Date(dayStartedAt).getTime();
      if (elapsedMs < SPEEDRUN_WINDOW_MINUTES * 60_000) {
        return { awarded: false, reason: 'too_fast' };
      }
    }

    const insert = await executor.query(
      `INSERT INTO weekly_xp_events (user_id, week_start_date, event_date, xp_type, xp_amount)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, event_date, xp_type) DO NOTHING`,
      [userId, getWeekStartDate(now), today, xpType, amount]
    );
    return { awarded: (insert.rowCount ?? 0) > 0 };
  } catch (err) {
    logError('awardXpForToday', err);
    return { awarded: false };
  }
}

interface DietDataShape {
  daily_calories: number;
  macros: { protein_g: number; carbs_g: number; fat_g: number };
  days: Record<string, DietDay>;
}

/**
 * Recalcula los macros del día (comidas del plan completadas + aperitivos) y,
 * si el usuario cerró el anillo (earnedMacroXp), otorga el XP de macros. Se llama
 * tras cualquier cambio que afecte los macros del día (comidas o food logs).
 */
export async function awardMacroXpForToday(
  executor: QueryExecutor,
  userId: string
): Promise<void> {
  try {
    const todayKey = DAYS_ES[new Date().getDay()];

    const [dietResult, logResult, foodLogsResult] = await Promise.all([
      executor.query(
        `SELECT diet_data FROM diets
         WHERE user_id = $1 AND is_active = true
         ORDER BY created_at DESC LIMIT 1`,
        [userId]
      ),
      executor.query<{ meals_completed: number; completed_meals: MealSlot[] }>(
        `SELECT meals_completed, completed_meals FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
        [userId]
      ),
      executor.query(
        `SELECT calories, protein_g, carbs_g, fat_g FROM food_logs
         WHERE user_id = $1 AND log_date = CURRENT_DATE`,
        [userId]
      ),
    ]);

    // Sin plan de dieta activo no hay objetivo contra el cual medir.
    if (dietResult.rows.length === 0) return;
    const dietData = dietResult.rows[0].diet_data as DietDataShape;

    const mealsCompleted = Number(logResult.rows[0]?.meals_completed ?? 0);
    const completedSlots: MealSlot[] = logResult.rows[0]?.completed_meals ?? [];
    const todayDiet = dietData.days?.[todayKey] ?? null;
    const completedMeals: MealItem[] = todayDiet
      ? completedSlots
          .map((slot) => todayDiet[slot])
          .filter((m): m is MealItem => Boolean(m))
      : [];

    // Las columnas NUMERIC de food_logs llegan como string: parsear antes de sumar.
    const foodLogs = foodLogsResult.rows.map((r) => ({
      calories: parseFloat(r.calories),
      protein_g: parseFloat(r.protein_g),
      carbs_g: parseFloat(r.carbs_g),
      fat_g: parseFloat(r.fat_g),
    }));

    const consumed = sumMacros(foodLogs, completedMeals);
    // Objetivo real de HOY = suma de las 4 comidas planeadas de hoy, no el
    // promedio semanal (`dietData.daily_calories`/`macros`).
    const target = dayPlannedTotals(todayDiet);

    if (earnedMacroXp(consumed, target, mealsCompleted)) {
      await awardXpForToday(executor, userId, 'macros', XP_RULES.macros);
    }
  } catch (err) {
    logError('awardMacroXpForToday', err);
  }
}

/**
 * Clasificación semanal: yo + mis amigos aceptados, ordenados por XP de la
 * semana actual (descendente). Sin cron: se agrega al vuelo por week_start_date,
 * igual que weekly_contracts. Los usuarios sin XP aparecen con 0 (LEFT JOIN).
 */
export async function getLeagueStandingsData(userId: string): Promise<LeagueStanding[]> {
  const weekStart = getWeekStartDate(new Date());

  const { rows } = await pool.query<PublicUserRow & { weekly_xp: string }>(
    `SELECT u.id, u.name, u.first_name, u.last_name, u.email, u.image, u.avatar_url, u.display_id,
            COALESCE(SUM(x.xp_amount), 0) AS weekly_xp
     FROM users u
     LEFT JOIN weekly_xp_events x
       ON x.user_id = u.id AND x.week_start_date = $2
     WHERE u.id = $1
        OR u.id IN (
          SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
          FROM friendships f
          WHERE (f.requester_id = $1 OR f.addressee_id = $1) AND f.status = 'accepted'
        )
     GROUP BY u.id`,
    [userId, weekStart]
  );

  return rows
    .map((row) => ({
      userId: row.id,
      name: rowName(row),
      avatarUrl: rowAvatar(row),
      weeklyXp: Number(row.weekly_xp),
      isCurrentUser: row.id === userId,
    }))
    .sort((a, b) => b.weeklyXp - a.weeklyXp || a.name.localeCompare(b.name));
}

/**
 * Guía de acción para llegar/mantenerse en el Top 1 de la liga:
 * combina la clasificación semanal (mi posición y la del líder) con los tipos
 * de XP que TODAVÍA no gané hoy, para decirle al usuario qué hacer ahora mismo.
 */
export async function getTopGuidanceData(userId: string): Promise<TopGuidance> {
  const standings = await getLeagueStandingsData(userId);

  // Siempre aparezco en mi propia clasificación; el `?? 0` es defensivo.
  const myIndex = standings.findIndex((s) => s.isCurrentUser);
  const myRank = myIndex + 1;
  const myWeeklyXp = standings[myIndex]?.weeklyXp ?? 0;

  let leaderName: string | null = null;
  let xpToTakeLead = 0;
  let marginOverSecond: number | null = null;

  if (myRank === 1) {
    // Ventaja sobre el 2º lugar (null si soy el único en la liga).
    const second = standings[1];
    marginOverSecond = second ? myWeeklyXp - second.weeklyXp : null;
  } else {
    const leader = standings[0];
    leaderName = leader?.name ?? null;
    xpToTakeLead = leader ? leader.weeklyXp - myWeeklyXp + 1 : 0;
  }

  // En paralelo: qué XP ya gané HOY y si hoy es día de descanso en mi rutina.
  const todayKey = DAYS_ES[new Date().getDay()];
  const [earnedResult, routineResult] = await Promise.all([
    // event_date se guarda con localYmd (ver awardXpForToday).
    pool.query<{ xp_type: string }>(
      `SELECT DISTINCT xp_type FROM weekly_xp_events
       WHERE user_id = $1 AND event_date = $2`,
      [userId, localYmd(new Date())]
    ),
    pool.query<{ routine_data: Record<string, WorkoutDay> }>(
      `SELECT routine_data FROM routines
       WHERE user_id = $1 AND is_active = true
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    ),
  ]);
  const earnedToday = new Set(earnedResult.rows.map((r) => r.xp_type));

  // En un día de descanso no hay entrenamiento que completar → el XP de workout
  // no es alcanzable hoy, así que no lo listamos como acción pendiente.
  const todayWorkout = routineResult.rows[0]?.routine_data?.[todayKey] ?? null;
  const isRestDay = !todayWorkout || todayWorkout.exercises.length === 0;

  // Solo los tipos de XP_RULES son acciones directas de la guía (chest_bonus,
  // añadido para el Reto de Descanso, no se gana desde aquí).
  const pendingToday: TopActionItem[] = (Object.keys(XP_RULES) as (keyof typeof XP_RULES)[])
    .filter((type) => !earnedToday.has(type))
    .filter((type) => !(type === 'workout' && isRestDay))
    .map((type) => ({ type, label: XP_ACTION_LABELS[type], xpAmount: XP_RULES[type] }));

  return { myRank, myWeeklyXp, leaderName, xpToTakeLead, marginOverSecond, pendingToday };
}
