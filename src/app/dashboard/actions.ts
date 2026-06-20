'use server';

import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { auth } from '@/auth';
import pool from '@/lib/db';
import { passwordSchema, firstZodError } from '@/lib/validation';
import { logError } from '@/lib/logger';
import type { MealItem, MealSlot, PlanDetail, WorkoutDay, ShoppingListItem, FullDietData } from '@/types/dashboard';

async function getAuthenticatedUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error('No autorizado');
  return session.user.id;
}

export async function markWorkoutComplete() {
  const userId = await getAuthenticatedUserId();

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, workout_completed)
     VALUES ($1, CURRENT_DATE, true)
     ON CONFLICT (user_id, log_date) DO UPDATE SET workout_completed = true`,
    [userId]
  );

  revalidatePath('/dashboard');
}

export async function finalizeWorkout(
  completedExercises: boolean[],
  missingReason: string | null
): Promise<void> {
  const userId = await getAuthenticatedUserId();

  // Always mark workout as completed when the user finalizes (even if partial)
  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, workout_completed, completed_exercises, missing_exercises_reason)
     VALUES ($1, CURRENT_DATE, true, $2::jsonb, $3)
     ON CONFLICT (user_id, log_date) DO UPDATE SET
       workout_completed = true,
       completed_exercises = $2::jsonb,
       missing_exercises_reason = $3`,
    [userId, JSON.stringify(completedExercises), missingReason ?? null]
  );

  revalidatePath('/dashboard');
}

export async function updateWaterLiters(liters: number) {
  const userId = await getAuthenticatedUserId();
  // Store as integer units of 0.25L (e.g. 2.5L → 10) to keep the column type intact
  const units = Math.round(Math.max(0, Math.min(20, liters)) * 4);

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, water_glasses)
     VALUES ($1, CURRENT_DATE, $2)
     ON CONFLICT (user_id, log_date) DO UPDATE SET water_glasses = $2`,
    [userId, units]
  );

  revalidatePath('/dashboard');
}

export async function updateMealsCompleted(count: number) {
  const userId = await getAuthenticatedUserId();
  const clamped = Math.max(0, Math.min(4, count));

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, meals_completed)
     VALUES ($1, CURRENT_DATE, $2)
     ON CONFLICT (user_id, log_date) DO UPDATE SET meals_completed = $2`,
    [userId, clamped]
  );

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

    // Sanitize: only persist the expected MealItem shape
    const meal: MealItem = {
      name: String(newMeal.name).trim(),
      calories: Math.round(Number(newMeal.calories)),
      protein_g: Math.round(Number(newMeal.protein_g)),
      carbs_g: Math.round(Number(newMeal.carbs_g)),
      fat_g: Math.round(Number(newMeal.fat_g)),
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
