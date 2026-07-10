'use server';

import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { auth } from '@/auth';
import pool, { withTransaction } from '@/lib/db';
import {
  passwordSchema,
  firstZodError,
  addFoodLogSchema,
  createFoodProductSchema,
  updateProfileSchema,
  type AddFoodLogInput,
  type CreateFoodProductInput,
} from '@/lib/validation';
import { logError } from '@/lib/logger';
import { actionRateLimit, ACTION_RATE_LIMITS } from '@/lib/rate-limit';
import { scaleNutrients, FOOD_PRODUCT_COLUMNS, mapFoodProductRow, type FoodProductRow } from '@/lib/food';
import { completeShoppingList, type Diet, type ShoppingItem } from '@/lib/plan-validation';
import { computeRecommendation, type LastSessionLog } from '@/lib/progression';
import { localYmd } from '@/lib/dates';
import {
  CONTRACT_GOAL_TYPES,
  DAY_KEYS_MON_FIRST,
  DAY_LABELS_SHORT,
  WATER_DAY_THRESHOLD_GLASSES,
  getMondayOf,
  isDayAchieved,
} from '@/lib/contracts';
import { XP_RULES, awardXpForToday, awardMacroXpForToday } from '@/lib/league';
import { CHAT_DAILY_LIMIT } from '@/lib/chat-limit';
import type {
  MealItem,
  MealIngredient,
  MealSlot,
  PlanDetail,
  WorkoutDay,
  ShoppingListItem,
  FullDietData,
  FoodLog,
  FoodProduct,
  Exercise,
  ExerciseWeightLog,
  ExerciseRecommendation,
  ContractGoalType,
  ContractDay,
  WeeklyContractView,
} from '@/types/dashboard';

async function getAuthenticatedUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error('No autorizado');
  return session.user.id;
}

/**
 * Consultas al Coach IA usadas hoy por el usuario. Lo lee `ProgressChatbox` al
 * montar para no reiniciar el contador al cambiar de pestaña o recargar; la
 * fuente de verdad del límite vive en la BD (ver `chat_usage_daily`).
 */
export async function getChatUsageToday(): Promise<{ used: number; max: number }> {
  const userId = await getAuthenticatedUserId();
  const { rows } = await pool.query<{ message_count: number }>(
    `SELECT message_count FROM chat_usage_daily WHERE user_id = $1 AND usage_date = CURRENT_DATE`,
    [userId]
  );
  return { used: rows[0]?.message_count ?? 0, max: CHAT_DAILY_LIMIT };
}

// NOTA (juego limpio de Liga): esta función no tiene llamadores activos hoy. Si
// se vuelve a usar, es un camino SIN verificación de Modo Enfoque ni de tiempo —
// debe tratarse igual que el checklist rápido: guarda la racha pero el XP de
// workout que otorga aquí no pasa por las reglas de la Feature 2 (no hay sesión).
export async function markWorkoutComplete() {
  const userId = await getAuthenticatedUserId();

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, workout_completed, day_started_at)
     VALUES ($1, CURRENT_DATE, true, NOW())
     ON CONFLICT (user_id, log_date) DO UPDATE SET
       workout_completed = true,
       day_started_at = COALESCE(daily_logs.day_started_at, NOW())`,
    [userId]
  );

  await awardXpForToday(pool, userId, 'workout', XP_RULES.workout);

  revalidatePath('/dashboard');
}

/**
 * Abre una sesión de Modo Enfoque ANTES de que el usuario empiece a entrenar.
 * `started_at` lo pone el servidor (nunca el cliente), así el tiempo real de la
 * sesión no se puede falsear. El id se consume al finalizar (evita replay).
 */
export async function startFocusSession(expectedMinutes: number): Promise<{ sessionId: string }> {
  const userId = await getAuthenticatedUserId();
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO workout_focus_sessions (user_id, expected_minutes) VALUES ($1, $2) RETURNING id`,
    [userId, Math.max(1, Math.round(expectedMinutes))]
  );
  return { sessionId: rows[0].id };
}

/**
 * Finaliza el entrenamiento del día. La racha/anillo personal SIEMPRE se guarda,
 * sin importar el camino o el tiempo — nunca castigamos el progreso personal,
 * solo el XP competitivo de la Liga:
 *  - sin sesión de Modo Enfoque → nunca cuenta para la Liga;
 *  - sesión más corta que el 60% del tiempo estimado → tampoco;
 *  - el chokepoint anti-speedrun (awardXpForToday) puede bloquearlo aun así.
 */
export async function finalizeWorkout(
  completedExercises: boolean[],
  missingReason: string | null,
  focusSessionId?: string | null
): Promise<{ leagueXpAwarded: boolean; reason?: 'no_focus_mode' | 'too_short' | 'too_fast' }> {
  const userId = await getAuthenticatedUserId();

  // Always mark workout as completed when the user finalizes (even if partial).
  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, workout_completed, completed_exercises, missing_exercises_reason, day_started_at)
     VALUES ($1, CURRENT_DATE, true, $2::jsonb, $3, NOW())
     ON CONFLICT (user_id, log_date) DO UPDATE SET
       workout_completed = true,
       completed_exercises = $2::jsonb,
       missing_exercises_reason = $3,
       day_started_at = COALESCE(daily_logs.day_started_at, NOW())`,
    [userId, JSON.stringify(completedExercises), missingReason ?? null]
  );

  // Sin sesión de Modo Enfoque → nunca cuenta para la Liga (checklist rápido).
  if (!focusSessionId) {
    revalidatePath('/dashboard');
    return { leagueXpAwarded: false, reason: 'no_focus_mode' };
  }

  // Consumimos la sesión de forma ATÓMICA: `WHERE consumed_at IS NULL` + RETURNING
  // garantiza que solo UNA request (ante doble clic / reintento de red) gana la
  // fila y avanza a otorgar XP; el resto obtiene rowCount 0 y se trata como sesión
  // ya usada. Evita el hueco del patrón SELECT-luego-UPDATE, donde dos requests
  // podían leer consumed_at = NULL a la vez.
  const session = await pool.query<{ started_at: Date; expected_minutes: number }>(
    `UPDATE workout_focus_sessions SET consumed_at = NOW()
     WHERE id = $1 AND user_id = $2 AND consumed_at IS NULL
     RETURNING started_at, expected_minutes`,
    [focusSessionId, userId]
  );
  const s = session.rows[0];

  // Sesión inexistente o ya usada (evita reintentos/replay del mismo id) → igual que no tener sesión.
  if (!s) {
    revalidatePath('/dashboard');
    return { leagueXpAwarded: false, reason: 'no_focus_mode' };
  }

  const elapsedMinutes = (Date.now() - new Date(s.started_at).getTime()) / 60_000;
  const THRESHOLD_RATIO = 0.6; // al menos 60% del tiempo estimado de la rutina
  if (elapsedMinutes < s.expected_minutes * THRESHOLD_RATIO) {
    revalidatePath('/dashboard');
    return { leagueXpAwarded: false, reason: 'too_short' };
  }

  const result = await awardXpForToday(pool, userId, 'workout', XP_RULES.workout);
  revalidatePath('/dashboard');
  return { leagueXpAwarded: result.awarded, reason: result.awarded ? undefined : 'too_fast' };
}

export async function updateWaterLiters(liters: number) {
  const userId = await getAuthenticatedUserId();
  // Store as integer units of 0.25L (e.g. 2.5L → 10) to keep the column type intact
  const units = Math.round(Math.max(0, Math.min(20, liters)) * 4);

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, water_glasses, day_started_at)
     VALUES ($1, CURRENT_DATE, $2, NOW())
     ON CONFLICT (user_id, log_date) DO UPDATE SET
       water_glasses = $2,
       day_started_at = COALESCE(daily_logs.day_started_at, NOW())`,
    [userId, units]
  );

  // XP de agua al cumplir la meta del día (≥ 2.0 L). Idempotente por el UNIQUE:
  // reescribir el agua por encima del umbral no vuelve a sumar puntos.
  if (units >= WATER_DAY_THRESHOLD_GLASSES) {
    await awardXpForToday(pool, userId, 'water', XP_RULES.water);
  }

  revalidatePath('/dashboard');
}

export async function updateMealsCompleted(mealKeys: MealSlot[]): Promise<void> {
  const userId = await getAuthenticatedUserId();

  // Valida contra los 4 slots conocidos y deduplica (defensivo).
  const validKeys = Array.from(new Set(mealKeys)).filter((k): k is MealSlot =>
    MEAL_SLOTS.includes(k)
  );

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, meals_completed, completed_meals, day_started_at)
     VALUES ($1, CURRENT_DATE, $2, $3::jsonb, NOW())
     ON CONFLICT (user_id, log_date) DO UPDATE SET
       meals_completed = $2,
       completed_meals = $3::jsonb,
       day_started_at = COALESCE(daily_logs.day_started_at, NOW())`,
    [userId, validKeys.length, JSON.stringify(validKeys)]
  );

  await awardMacroXpForToday(pool, userId);

  revalidatePath('/dashboard');
}

export async function toggleShoppingItem(dietId: string, index: number, checked: boolean) {
  const userId = await getAuthenticatedUserId();

  await pool.query(
    `UPDATE diets
     SET shopping_list = jsonb_set(
       shopping_list,
       ARRAY[$2::text, 'checked'],
       to_jsonb($3::boolean)
     )
     WHERE id = $1 AND user_id = $4`,
    [dietId, index, checked, userId]
  );

  revalidatePath('/dashboard');
}

const DAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export async function swapMealInDatabase(
  dietId: string,
  mealSlot: MealSlot,
  newMeal: MealItem
): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    if (!MEAL_SLOTS.includes(mealSlot)) {
      return { success: false, error: 'Tiempo de comida inválido.' };
    }

    // Sanitize: only persist the expected MealItem shape. Conservamos los
    // ingredientes estructurados (fuente de verdad para la lista de súper).
    const ingredients: MealIngredient[] = Array.isArray(newMeal.ingredients)
      ? newMeal.ingredients
          .filter((ing): ing is MealIngredient => Boolean(ing && typeof ing.name === 'string' && ing.name.trim()))
          .map((ing) => ({ name: String(ing.name).trim(), quantity: String(ing.quantity ?? '').trim() }))
      : [];
    const meal: MealItem = {
      name: String(newMeal.name).trim(),
      calories: Math.round(Number(newMeal.calories)),
      protein_g: Math.round(Number(newMeal.protein_g)),
      carbs_g: Math.round(Number(newMeal.carbs_g)),
      fat_g: Math.round(Number(newMeal.fat_g)),
      ingredients,
    };
    if (!meal.name || [meal.calories, meal.protein_g, meal.carbs_g, meal.fat_g].some(Number.isNaN)) {
      return { success: false, error: 'Platillo inválido.' };
    }

    const todayKey = DAYS_ES[new Date().getDay()];

    const result = await pool.query(
      `UPDATE diets
       SET diet_data = jsonb_set(
         diet_data,
         ARRAY['days', $2::text, $3::text],
         $4::jsonb
       )
       WHERE id = $1 AND user_id = $5
         AND diet_data #> ARRAY['days', $2::text, $3::text] IS NOT NULL`,
      [dietId, todayKey, mealSlot, JSON.stringify(meal), userId]
    );

    if (result.rowCount === 0) {
      return { success: false, error: 'No se encontró el platillo a reemplazar.' };
    }

    // El platillo sustituto puede traer ingredientes que no estaban en la lista
    // de súper de la semana. Recompletamos la lista con el diet_data ya
    // actualizado para que un swap nunca deje ingredientes nuevos fuera.
    const refreshed = await pool.query(
      `SELECT diet_data, shopping_list FROM diets WHERE id = $1 AND user_id = $2`,
      [dietId, userId]
    );
    const row = refreshed.rows[0];
    if (row) {
      const dietData = row.diet_data as unknown as Diet;
      const currentList = (Array.isArray(row.shopping_list) ? row.shopping_list : []) as ShoppingItem[];
      const completeList = completeShoppingList(dietData, currentList);
      if (completeList.length !== currentList.length) {
        await pool.query(
          `UPDATE diets SET shopping_list = $2::jsonb WHERE id = $1 AND user_id = $3`,
          [dietId, JSON.stringify(completeList), userId]
        );
      }
    }

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    console.error('[swapMealInDatabase]', err);
    return { success: false, error: 'No se pudo guardar el cambio. Intenta de nuevo.' };
  }
}

const MAIN_GOALS = ['lose_weight', 'gain_muscle', 'maintain', 'endurance'] as const;
type MainGoal = (typeof MAIN_GOALS)[number];

export async function updateFitnessProfile(input: {
  weightKg: number;
  heightCm: number;
  mainGoal: MainGoal;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    const weightKg = Math.round(Math.max(20, Math.min(400, input.weightKg)) * 10) / 10;
    const heightCm = Math.round(Math.max(80, Math.min(260, input.heightCm)) * 10) / 10;

    if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm)) {
      return { success: false, error: 'Peso o altura inválidos.' };
    }
    if (!MAIN_GOALS.includes(input.mainGoal)) {
      return { success: false, error: 'Objetivo inválido.' };
    }

    const result = await pool.query(
      `UPDATE user_profiles
       SET weight_kg = $2, height_cm = $3, main_goal = $4, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, weightKg, heightCm, input.mainGoal]
    );

    if (result.rowCount === 0) {
      return { success: false, error: 'Perfil no encontrado. Completa el onboarding.' };
    }

    // Mantén sincronizada la gráfica de evolución: registra el peso de hoy.
    await pool.query(
      `INSERT INTO weight_logs (user_id, recorded_date, weight_kg)
       VALUES ($1, CURRENT_DATE, $2)
       ON CONFLICT (user_id, recorded_date) DO UPDATE SET weight_kg = EXCLUDED.weight_kg`,
      [userId, weightKg]
    );

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    console.error('[updateFitnessProfile]', err);
    return { success: false, error: 'No se pudo guardar. Intenta de nuevo.' };
  }
}

// ----------------------------------------------------------------------------
// Identidad de usuario (Fase 1 — nombre y avatar)
// ----------------------------------------------------------------------------

/** Actualiza el nombre y apellido del usuario. */
export async function updateUserProfile(input: {
  firstName: string;
  lastName: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    const parsed = updateProfileSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: firstZodError(parsed.error) };
    }
    const { firstName, lastName } = parsed.data;

    await pool.query(
      `UPDATE users
       SET first_name = $2, last_name = $3,
           name = COALESCE(name, $4),
           updated_at = NOW()
       WHERE id = $1`,
      [userId, firstName, lastName, `${firstName} ${lastName}`]
    );

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('updateUserProfile', err);
    return { success: false, error: 'No se pudo guardar tu nombre. Intenta de nuevo.' };
  }
}

// Límite del data URL del avatar. base64 pesa ~1.37× los bytes; con 2.7 MB de
// string el archivo original es < ~2 MB (lo que valida el cliente).
const AVATAR_MAX_CHARS = 2_700_000;

// Solo imágenes raster codificadas en base64 (png/jpg/webp — lo que sube el
// cliente). Excluye `svg+xml` y payloads arbitrarios etiquetados como imagen; el
// grupo base64 exige que el contenido decodifique estructuralmente.
const AVATAR_DATA_URL_RE = /^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Actualiza la foto de perfil (data URL base64). Tiene prioridad sobre Google. */
export async function updateUserAvatar(
  avatarDataUrl: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    const rl = actionRateLimit('user:avatar', userId, ACTION_RATE_LIMITS.avatarUpload);
    if (rl) return { success: false, error: rl.error };

    // El tope de tamaño se valida ANTES del regex: un payload gigante no debe
    // llegar a evaluarse contra la expresión regular (evita trabajo innecesario).
    if (typeof avatarDataUrl !== 'string' || avatarDataUrl.length > AVATAR_MAX_CHARS) {
      return { success: false, error: 'La imagen debe pesar menos de 2 MB.' };
    }
    if (!AVATAR_DATA_URL_RE.test(avatarDataUrl)) {
      return { success: false, error: 'Formato de imagen inválido. Usa PNG, JPG o WebP.' };
    }

    await pool.query('UPDATE users SET avatar_url = $2, updated_at = NOW() WHERE id = $1', [
      userId,
      avatarDataUrl,
    ]);

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('updateUserAvatar', err);
    return { success: false, error: 'No se pudo guardar la foto. Intenta de nuevo.' };
  }
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    const result = await pool.query<{ password_hash: string | null }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [userId]
    );
    const hash = result.rows[0]?.password_hash ?? null;
    if (!hash) {
      return { success: false, error: 'Tu cuenta inicia sesión con Google y no tiene contraseña.' };
    }

    const valid = await bcrypt.compare(input.currentPassword, hash);
    if (!valid) {
      return { success: false, error: 'La contraseña actual es incorrecta.' };
    }

    const parsed = passwordSchema.safeParse(input.newPassword);
    if (!parsed.success) {
      return { success: false, error: firstZodError(parsed.error) };
    }

    const newHash = await bcrypt.hash(parsed.data, 12);
    await pool.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [
      userId,
      newHash,
    ]);

    return { success: true };
  } catch (err) {
    logError('changePassword', err);
    return { success: false, error: 'No se pudo cambiar la contraseña. Intenta de nuevo.' };
  }
}

export async function deleteAccount(): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();
    // El esquema borra en cascada: perfil, rutinas, dietas, logs y pesos.
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    return { success: true };
  } catch (err) {
    logError('deleteAccount', err);
    return { success: false, error: 'No se pudo eliminar la cuenta. Intenta de nuevo.' };
  }
}

export async function logWeight(weightKg: number) {
  const userId = await getAuthenticatedUserId();

  await pool.query(
    `INSERT INTO weight_logs (user_id, recorded_date, weight_kg)
     VALUES ($1, CURRENT_DATE, $2)
     ON CONFLICT (user_id, recorded_date) DO UPDATE SET weight_kg = EXCLUDED.weight_kg`,
    [userId, weightKg]
  );

  revalidatePath('/dashboard');
}

// ----------------------------------------------------------------------------
// Aperitivos (registro de consumo + lista del día)
// ----------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Crea un producto en el catálogo COMPARTIDO (Fase 2): `source='user'`,
 * `created_by = userId`, `verified=false`. Si el código ya existe (otro usuario
 * lo creó en paralelo) devuelve el existente, evitando duplicados. Devuelve el
 * producto para encadenar directo con `addFoodLog`.
 */
export async function createFoodProduct(
  input: CreateFoodProductInput
): Promise<{ success: true; product: FoodProduct } | { success: false; error: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    const rl = actionRateLimit('food:create-product', userId, ACTION_RATE_LIMITS.createFoodProduct);
    if (rl) return { success: false, error: rl.error };

    const parsed = createFoodProductSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: firstZodError(parsed.error) };
    }
    const { barcode, name, brand, servingSizeG, per100g } = parsed.data;

    const insert = await pool.query<FoodProductRow>(
      `INSERT INTO food_products
         (barcode, name, brand, serving_size_g, calories, protein_g, carbs_g, fat_g, source, created_by, verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'user', $9, false)
       ON CONFLICT (barcode) DO NOTHING
       RETURNING ${FOOD_PRODUCT_COLUMNS}`,
      [
        barcode,
        name,
        brand || null,
        servingSizeG ?? null,
        per100g.calories,
        per100g.protein_g,
        per100g.carbs_g,
        per100g.fat_g,
        userId,
      ]
    );

    let row = insert.rows[0];
    if (!row) {
      // ON CONFLICT DO NOTHING no devolvió fila: el código ya existía → recupéralo.
      const existing = await pool.query<FoodProductRow>(
        `SELECT ${FOOD_PRODUCT_COLUMNS} FROM food_products WHERE barcode = $1 LIMIT 1`,
        [barcode]
      );
      row = existing.rows[0];
      if (!row) {
        return { success: false, error: 'No se pudo guardar el producto. Intenta de nuevo.' };
      }
    }

    revalidatePath('/dashboard/aperitivos');
    return { success: true, product: mapFoodProductRow(row) };
  } catch (err) {
    logError('createFoodProduct', err);
    return { success: false, error: 'No se pudo guardar el producto. Intenta de nuevo.' };
  }
}

/** Registra un aperitivo del día: escala los nutrientes por 100 g a la cantidad. */
export async function addFoodLog(
  input: AddFoodLogInput
): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    const rl = actionRateLimit('food:add-log', userId, ACTION_RATE_LIMITS.addFoodLog);
    if (rl) return { success: false, error: rl.error };

    const parsed = addFoodLogSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: firstZodError(parsed.error) };
    }
    const { productId, name, quantityG, per100g } = parsed.data;
    const macros = scaleNutrients(per100g, quantityG);

    await pool.query(
      `INSERT INTO food_logs
         (user_id, log_date, product_id, name, quantity_g, calories, protein_g, carbs_g, fat_g)
       VALUES ($1, CURRENT_DATE, $2, $3, $4, $5, $6, $7, $8)`,
      [userId, productId ?? null, name, quantityG, macros.calories, macros.protein_g, macros.carbs_g, macros.fat_g]
    );

    await awardMacroXpForToday(pool, userId);

    revalidatePath('/dashboard/aperitivos');
    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('addFoodLog', err);
    return { success: false, error: 'No se pudo registrar el aperitivo. Intenta de nuevo.' };
  }
}

/** Borra un aperitivo del día, solo si pertenece al usuario autenticado. */
export async function deleteFoodLog(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();
    if (typeof id !== 'string' || !UUID_RE.test(id)) {
      return { success: false, error: 'Identificador inválido.' };
    }

    const result = await pool.query('DELETE FROM food_logs WHERE id = $1 AND user_id = $2', [
      id,
      userId,
    ]);
    if (result.rowCount === 0) {
      return { success: false, error: 'No se encontró el aperitivo.' };
    }

    // Quitar un aperitivo puede sacar un macro de 'over' → recalcular por si ahora aplica.
    await awardMacroXpForToday(pool, userId);

    revalidatePath('/dashboard/aperitivos');
    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('deleteFoodLog', err);
    return { success: false, error: 'No se pudo borrar el aperitivo. Intenta de nuevo.' };
  }
}

/** Aperitivos registrados hoy por el usuario (más recientes primero). */
export async function getTodayFoodLogs(): Promise<FoodLog[]> {
  const userId = await getAuthenticatedUserId();

  const { rows } = await pool.query(
    `SELECT id, product_id, name, quantity_g, calories, protein_g, carbs_g, fat_g
     FROM food_logs
     WHERE user_id = $1 AND log_date = CURRENT_DATE
     ORDER BY created_at DESC`,
    [userId]
  );

  return rows.map((r) => ({
    id: r.id as string,
    productId: (r.product_id as string | null) ?? null,
    name: r.name as string,
    quantityG: parseFloat(r.quantity_g),
    calories: parseFloat(r.calories),
    protein_g: parseFloat(r.protein_g),
    carbs_g: parseFloat(r.carbs_g),
    fat_g: parseFloat(r.fat_g),
  }));
}

export async function fetchPlanDetail(routineId: string): Promise<PlanDetail | null> {
  try {
    const userId = await getAuthenticatedUserId();

    const routineResult = await pool.query(
      `SELECT routine_data, week_start_date, justificacion_progreso
       FROM routines WHERE id = $1 AND user_id = $2`,
      [routineId, userId]
    );

    if (routineResult.rows.length === 0) return null;
    const routineRow = routineResult.rows[0];

    const weekStartRaw = routineRow.week_start_date;
    const weekStartDate = weekStartRaw instanceof Date
      ? weekStartRaw.toISOString().split('T')[0]
      : String(weekStartRaw);

    // Match the diet that was active for the same week
    const dietResult = await pool.query(
      `SELECT diet_data, shopping_list
       FROM diets
       WHERE user_id = $1 AND week_start_date = $2
       ORDER BY created_at DESC LIMIT 1`,
      [userId, weekStartDate]
    );

    if (dietResult.rows.length === 0) return null;
    const dietRow = dietResult.rows[0];

    return {
      routineData: routineRow.routine_data as Record<string, WorkoutDay>,
      dietData: dietRow.diet_data as FullDietData,
      shoppingList: (dietRow.shopping_list as ShoppingListItem[]) ?? [],
      justificacionProgreso: (routineRow.justificacion_progreso as string | null) ?? null,
      weekStartDate,
    };
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// Fase 2A — Progresión de cargas
// ----------------------------------------------------------------------------

/** Registra (o actualiza) el peso/reps de un ejercicio para HOY. */
export async function logExerciseWeight(input: {
  exerciseName: string;
  weightKg: number | null;
  repsAchieved: number;
  setsCompleted: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    const exerciseName = String(input.exerciseName ?? '').trim();
    if (!exerciseName) return { success: false, error: 'Nombre de ejercicio inválido.' };

    const weightKg =
      input.weightKg == null || Number.isNaN(Number(input.weightKg))
        ? null
        : Math.max(0, Math.min(1000, Math.round(Number(input.weightKg) * 100) / 100));
    const repsAchieved = Math.max(0, Math.min(1000, Math.round(Number(input.repsAchieved) || 0)));
    const setsCompleted = Math.max(0, Math.min(100, Math.round(Number(input.setsCompleted) || 0)));

    await pool.query(
      `INSERT INTO exercise_weight_logs
         (user_id, log_date, exercise_name, weight_kg, reps_achieved, sets_completed)
       VALUES ($1, CURRENT_DATE, $2, $3, $4, $5)
       ON CONFLICT (user_id, log_date, exercise_name) DO UPDATE SET
         weight_kg = EXCLUDED.weight_kg,
         reps_achieved = EXCLUDED.reps_achieved,
         sets_completed = EXCLUDED.sets_completed`,
      [userId, exerciseName, weightKg, repsAchieved, setsCompleted]
    );

    return { success: true };
  } catch (err) {
    logError('logExerciseWeight', err);
    return { success: false, error: 'No se pudo guardar el peso. Intenta de nuevo.' };
  }
}

/** Última entrada registrada de cada ejercicio para el usuario. */
export async function getExerciseHistory(exerciseNames: string[]): Promise<ExerciseWeightLog[]> {
  const userId = await getAuthenticatedUserId();
  if (!Array.isArray(exerciseNames) || exerciseNames.length === 0) return [];

  const { rows } = await pool.query(
    `SELECT DISTINCT ON (exercise_name)
       exercise_name, weight_kg, reps_achieved, sets_completed, log_date
     FROM exercise_weight_logs
     WHERE user_id = $1 AND exercise_name = ANY($2)
     ORDER BY exercise_name, log_date DESC`,
    [userId, exerciseNames]
  );

  return rows.map((r) => ({
    exerciseName: r.exercise_name as string,
    weightKg: r.weight_kg == null ? null : parseFloat(r.weight_kg),
    repsAchieved: Number(r.reps_achieved),
    setsCompleted: Number(r.sets_completed),
    logDate: r.log_date instanceof Date ? localYmd(r.log_date) : String(r.log_date).slice(0, 10),
  }));
}

/** Recomendación de carga por ejercicio (progresión matemática simple). */
export async function getWeightRecommendations(
  exercises: Exercise[]
): Promise<ExerciseRecommendation[]> {
  if (!Array.isArray(exercises) || exercises.length === 0) return [];

  const history = await getExerciseHistory(exercises.map((e) => e.name));
  const lastByName = new Map<string, LastSessionLog>(
    history.map((h) => [
      h.exerciseName,
      { weightKg: h.weightKg, repsAchieved: h.repsAchieved, setsCompleted: h.setsCompleted },
    ])
  );

  return exercises.map((ex) =>
    computeRecommendation(ex.name, ex.sets, ex.reps, lastByName.get(ex.name) ?? null)
  );
}

// ----------------------------------------------------------------------------
// Fase 2B — Contrato semanal
// ----------------------------------------------------------------------------

/** Progreso del contrato (días logrados) y desglose por día para una semana. */
async function weekProgress(
  userId: string,
  monday: Date,
  goalType: ContractGoalType
): Promise<{ progress: number; days: ContractDay[] }> {
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const { rows } = await pool.query(
    `SELECT log_date, workout_completed, water_glasses, meals_completed
     FROM daily_logs
     WHERE user_id = $1 AND log_date >= $2 AND log_date <= $3`,
    [userId, localYmd(monday), localYmd(sunday)]
  );

  const byDate = new Map<string, { workout_completed: boolean; water_glasses: number; meals_completed: number }>();
  for (const r of rows) {
    const key = r.log_date instanceof Date ? localYmd(r.log_date) : String(r.log_date).slice(0, 10);
    byDate.set(key, {
      workout_completed: Boolean(r.workout_completed),
      water_glasses: Number(r.water_glasses ?? 0),
      meals_completed: Number(r.meals_completed ?? 0),
    });
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const days: ContractDay[] = [];
  let progress = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const dayKey = DAY_KEYS_MON_FIRST[i];
    const row = byDate.get(localYmd(d));
    const achieved = row ? isDayAchieved(goalType, row) : false;
    if (achieved) progress += 1;
    days.push({ key: dayKey, label: DAY_LABELS_SHORT[dayKey], achieved, isFuture: d > today });
  }

  return { progress, days };
}

/**
 * Devuelve el contrato de la semana actual (con progreso en vivo). Si no existe
 * y hoy es lunes, crea uno por defecto; si no existe y no es lunes, devuelve null.
 */
export async function getOrCreateWeeklyContract(): Promise<WeeklyContractView> {
  const userId = await getAuthenticatedUserId();
  const now = new Date();
  const monday = getMondayOf(now);
  const mondayStr = localYmd(monday);

  const selectSql = `SELECT id, goal_type, goal_value, is_completed, evaluated_at
     FROM weekly_contracts WHERE user_id = $1 AND week_start_date = $2`;

  let row = (await pool.query(selectSql, [userId, mondayStr])).rows[0];

  if (!row && now.getDay() === 1) {
    await pool.query(
      `INSERT INTO weekly_contracts (user_id, week_start_date, goal_type, goal_value)
       VALUES ($1, $2, 'train_days', 3)
       ON CONFLICT (user_id, week_start_date) DO NOTHING`,
      [userId, mondayStr]
    );
    row = (await pool.query(selectSql, [userId, mondayStr])).rows[0];
  }

  if (!row) return { contract: null, days: [] };

  const goalType = row.goal_type as ContractGoalType;
  const { progress, days } = await weekProgress(userId, monday, goalType);

  return {
    contract: {
      id: row.id as string,
      weekStartDate: mondayStr,
      goalType,
      goalValue: Number(row.goal_value),
      isCompleted: Boolean(row.is_completed),
      currentProgress: progress,
      evaluatedAt: row.evaluated_at ? new Date(row.evaluated_at).toISOString() : null,
    },
    days,
  };
}

/** Crea o reemplaza el contrato de la semana actual (si aún no fue evaluado). */
export async function setWeeklyContract(input: {
  goalType: ContractGoalType;
  goalValue: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await getAuthenticatedUserId();

    if (!CONTRACT_GOAL_TYPES.includes(input.goalType)) {
      return { success: false, error: 'Objetivo inválido.' };
    }
    const goalValue = Math.round(Number(input.goalValue));
    if (!Number.isFinite(goalValue) || goalValue < 1 || goalValue > 7) {
      return { success: false, error: 'El objetivo debe estar entre 1 y 7 días.' };
    }

    const mondayStr = localYmd(getMondayOf(new Date()));

    const existing = (
      await pool.query(
        `SELECT evaluated_at FROM weekly_contracts WHERE user_id = $1 AND week_start_date = $2`,
        [userId, mondayStr]
      )
    ).rows[0];
    if (existing?.evaluated_at) {
      return { success: false, error: 'El contrato de esta semana ya fue evaluado.' };
    }

    await pool.query(
      `INSERT INTO weekly_contracts (user_id, week_start_date, goal_type, goal_value, is_completed, evaluated_at)
       VALUES ($1, $2, $3, $4, false, NULL)
       ON CONFLICT (user_id, week_start_date) DO UPDATE SET
         goal_type = EXCLUDED.goal_type,
         goal_value = EXCLUDED.goal_value,
         is_completed = false,
         evaluated_at = NULL`,
      [userId, mondayStr, input.goalType, goalValue]
    );

    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    logError('setWeeklyContract', err);
    return { success: false, error: 'No se pudo guardar el contrato. Intenta de nuevo.' };
  }
}

/**
 * Evalúa los contratos pendientes: marca como cumplidos/no cumplidos los que ya
 * alcanzaron su objetivo o cuya semana terminó, e inserta la insignia si toca.
 * Se llama en el load del dashboard. Devuelve `justCompleted` para la animación.
 */
export async function evaluateWeeklyContract(): Promise<{ justCompleted: boolean }> {
  try {
    const userId = await getAuthenticatedUserId();
    const todayMondayStr = localYmd(getMondayOf(new Date()));

    const { rows } = await pool.query(
      `SELECT id, week_start_date, goal_type, goal_value
       FROM weekly_contracts
       WHERE user_id = $1 AND evaluated_at IS NULL`,
      [userId]
    );
    if (rows.length === 0) return { justCompleted: false };

    let justCompleted = false;

    await withTransaction(async (client) => {
      for (const row of rows) {
        const weekStartRaw = row.week_start_date;
        const monday = getMondayOf(
          weekStartRaw instanceof Date ? weekStartRaw : new Date(`${String(weekStartRaw).slice(0, 10)}T00:00:00`)
        );
        const goalType = row.goal_type as ContractGoalType;
        const { progress } = await weekProgress(userId, monday, goalType);
        const met = progress >= Number(row.goal_value);
        const weekEnded = localYmd(monday) < todayMondayStr;

        if (!met && !weekEnded) continue; // semana en curso aún sin cumplir

        await client.query(
          `UPDATE weekly_contracts SET is_completed = $2, evaluated_at = NOW() WHERE id = $1`,
          [row.id, met]
        );

        if (met) {
          await client.query(
            `INSERT INTO user_badges (user_id, badge_type, badge_data)
             VALUES ($1, 'weekly_contract', $2::jsonb)`,
            [userId, JSON.stringify({ goalType, goalValue: Number(row.goal_value), weekStart: localYmd(monday) })]
          );
          if (localYmd(monday) === todayMondayStr) justCompleted = true;
        }
      }
    });

    return { justCompleted };
  } catch (err) {
    logError('evaluateWeeklyContract', err);
    return { justCompleted: false };
  }
}
