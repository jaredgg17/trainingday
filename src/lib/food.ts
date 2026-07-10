import type { DietDay, FoodProduct, MacroTotals, MealItem } from '@/types/dashboard';

/**
 * Lógica de cálculo de macros para la pantalla de Aperitivos.
 * Funciones puras (sin acceso a BD ni red) para poder testearlas de forma aislada.
 */

/** Nutrientes por 100 g de un producto. */
export type Per100g = MacroTotals;

/** Redondea a 2 decimales evitando ruido de coma flotante. */
function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Escala los nutrientes por 100 g a la cantidad consumida (en gramos).
 * Ej.: 50 g de un producto con 100 kcal/100 g → 50 kcal.
 * Con `quantityG = 0` devuelve todo en cero.
 */
export function scaleNutrients(per100g: Per100g, quantityG: number): MacroTotals {
  const factor = Math.max(0, quantityG) / 100;
  return {
    calories: round2(per100g.calories * factor),
    protein_g: round2(per100g.protein_g * factor),
    carbs_g: round2(per100g.carbs_g * factor),
    fat_g: round2(per100g.fat_g * factor),
  };
}

/** Cualquier objeto con los cuatro nutrientes (food log o comida del plan). */
type MacroSource = Pick<MacroTotals, 'calories' | 'protein_g' | 'carbs_g' | 'fat_g'>;

/**
 * Suma los macros consumidos del día: comidas del plan marcadas como completadas
 * + aperitivos registrados (food_logs). Cada elemento ya trae sus macros totales.
 */
export function sumMacros(
  foodLogs: MacroSource[],
  completedMeals: MealItem[]
): MacroTotals {
  const all: MacroSource[] = [...foodLogs, ...completedMeals];
  const total = all.reduce<MacroTotals>(
    (acc, item) => ({
      calories: acc.calories + (item.calories || 0),
      protein_g: acc.protein_g + (item.protein_g || 0),
      carbs_g: acc.carbs_g + (item.carbs_g || 0),
      fat_g: acc.fat_g + (item.fat_g || 0),
    }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
  );
  return {
    calories: round2(total.calories),
    protein_g: round2(total.protein_g),
    carbs_g: round2(total.carbs_g),
    fat_g: round2(total.fat_g),
  };
}

/**
 * Suma de las 4 comidas PLANEADAS de un día específico (el objetivo real de
 * ESE día, no el promedio semanal de `dietData.daily_calories`/`macros`).
 * Reusa `sumMacros` con un solo "food log" vacío.
 */
export function dayPlannedTotals(day: DietDay | null): MacroTotals {
  if (!day) return { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  return sumMacros([], [day.breakfast, day.lunch, day.dinner, day.snack]);
}

/**
 * Columnas de `food_products` (en orden) para SELECT/RETURNING consistentes
 * entre la API de lookup y las server actions. Se usa con `mapFoodProductRow`.
 */
export const FOOD_PRODUCT_COLUMNS =
  'id, barcode, name, brand, serving_size_g, calories, protein_g, carbs_g, fat_g, source, verified';

/** Fila cruda de `food_products` (pg devuelve las columnas NUMERIC como string). */
export interface FoodProductRow {
  id: string;
  barcode: string;
  name: string;
  brand: string | null;
  serving_size_g: string | null;
  calories: string;
  protein_g: string;
  carbs_g: string;
  fat_g: string;
  source: string;
  verified: boolean;
}

/** Convierte una fila de `food_products` al tipo de dominio `FoodProduct`. */
export function mapFoodProductRow(row: FoodProductRow): FoodProduct {
  return {
    id: row.id,
    barcode: row.barcode,
    name: row.name,
    brand: row.brand,
    serving_size_g: row.serving_size_g != null ? parseFloat(row.serving_size_g) : null,
    calories: parseFloat(row.calories),
    protein_g: parseFloat(row.protein_g),
    carbs_g: parseFloat(row.carbs_g),
    fat_g: parseFloat(row.fat_g),
    source: row.source === 'off' ? 'off' : 'user',
    verified: row.verified,
  };
}

/** Estado de un anillo de macro según el consumo respecto al objetivo. */
export type RingState = 'ok' | 'near' | 'over';

/**
 * Calcula el estado de un anillo:
 *   - 'ok'   → consumido < 85% del objetivo (verde)
 *   - 'near' → consumido entre 85% y 100% (ámbar)
 *   - 'over' → consumido > 100% (rojo, "estás afectando tu plan")
 *
 * Bordes: con `target <= 0` no hay objetivo válido; se considera 'over' si ya
 * hay consumo y 'ok' si no.
 */
export function ringState(consumed: number, target: number): RingState {
  if (target <= 0) return consumed > 0 ? 'over' : 'ok';
  const ratio = consumed / target;
  if (ratio > 1) return 'over';
  if (ratio >= 0.85) return 'near';
  return 'ok';
}
