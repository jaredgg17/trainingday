import { z } from 'zod';

/**
 * Validación matemática y estructural de los planes generados por la IA.
 * Es la propuesta de valor de la app: garantiza que las calorías y macros
 * declarados por el modelo sean coherentes antes de persistir el plan.
 *
 * Reutilizable entre /api/onboarding, /api/recalculate y /api/swap-meal.
 */

export const DAYS = [
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
  'domingo',
] as const;
export type Day = (typeof DAYS)[number];

// Tolerancias: 3% relativo con un piso absoluto para no fallar por redondeos.
export const CAL_TOLERANCE_PCT = 0.03;
export const CAL_TOLERANCE_MIN = 50; // kcal

function tolerance(target: number): number {
  return Math.max(CAL_TOLERANCE_MIN, target * CAL_TOLERANCE_PCT);
}

// ----------------------------------------------------------------------------
// Esquemas estructurales (zod)
// ----------------------------------------------------------------------------

export const mealSchema = z.object({
  name: z.string().min(1),
  calories: z.coerce.number().min(0),
  protein_g: z.coerce.number().min(0),
  carbs_g: z.coerce.number().min(0),
  fat_g: z.coerce.number().min(0),
});
export type Meal = z.infer<typeof mealSchema>;

const exerciseSchema = z.object({
  name: z.string().min(1),
  sets: z.coerce.number().min(0).optional(),
  reps: z.union([z.string(), z.number()]).optional(),
  rest_seconds: z.coerce.number().min(0).optional(),
  notes: z.string().optional(),
});

const routineDaySchema = z.object({
  name: z.string(),
  focus: z.string(),
  duration_minutes: z.coerce.number().min(0),
  exercises: z.array(exerciseSchema),
});

const dayMealsSchema = z.object({
  breakfast: mealSchema,
  lunch: mealSchema,
  dinner: mealSchema,
  snack: mealSchema,
});

/** Construye un esquema de objeto con exactamente los 7 días como claves. */
function sevenDayObject<T extends z.ZodTypeAny>(value: T) {
  const shape = Object.fromEntries(DAYS.map((d) => [d, value])) as Record<Day, T>;
  return z.object(shape);
}

export const routineSchema = sevenDayObject(routineDaySchema);
export type Routine = z.infer<typeof routineSchema>;

export const dietSchema = z.object({
  daily_calories: z.coerce.number().min(1),
  macros: z.object({
    protein_g: z.coerce.number().min(0),
    carbs_g: z.coerce.number().min(0),
    fat_g: z.coerce.number().min(0),
  }),
  days: sevenDayObject(dayMealsSchema),
});
export type Diet = z.infer<typeof dietSchema>;

export const shoppingItemSchema = z.object({
  ingredient: z.string().min(1),
  quantity: z.union([z.string(), z.number()]).transform(String),
  category: z.string().min(1),
  checked: z.boolean().optional().default(false),
});
export const shoppingListSchema = z.array(shoppingItemSchema);
export type ShoppingItem = z.infer<typeof shoppingItemSchema>;

// ----------------------------------------------------------------------------
// Resultado de validación
// ----------------------------------------------------------------------------

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: string[] };

function zodErrorList(err: z.ZodError): string[] {
  return err.issues.slice(0, 6).map((i) => {
    const path = i.path.join('.');
    return path ? `${path}: ${i.message}` : i.message;
  });
}

// ----------------------------------------------------------------------------
// Validadores públicos (estructura + matemática)
// ----------------------------------------------------------------------------

export function validateRoutine(raw: unknown): ValidationResult<z.infer<typeof routineSchema>> {
  const parsed = routineSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, errors: ['Rutina con estructura inválida.', ...zodErrorList(parsed.error)] };
  }
  const routine = parsed.data;
  const errors: string[] = [];

  for (const day of DAYS) {
    const d = routine[day];
    const isRest = d.duration_minutes === 0;
    if (isRest && d.exercises.length > 0) {
      errors.push(`${day}: día de descanso (0 min) no debe tener ejercicios.`);
    }
    if (!isRest && d.exercises.length === 0) {
      errors.push(`${day}: día de entrenamiento (${d.duration_minutes} min) sin ejercicios.`);
    }
  }

  return errors.length ? { success: false, errors } : { success: true, data: routine };
}

export function validateDiet(raw: unknown): ValidationResult<z.infer<typeof dietSchema>> {
  const parsed = dietSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, errors: ['Dieta con estructura inválida.', ...zodErrorList(parsed.error)] };
  }
  const diet = parsed.data;
  const errors: string[] = [];
  const daily = diet.daily_calories;
  const tol = tolerance(daily);

  // Coherencia de macros globales con las calorías diarias.
  const macroCals = diet.macros.protein_g * 4 + diet.macros.carbs_g * 4 + diet.macros.fat_g * 9;
  if (Math.abs(macroCals - daily) > tol) {
    errors.push(
      `Macros incoherentes: ${Math.round(macroCals)} kcal calculadas vs ${daily} kcal objetivo (tolerancia ±${Math.round(tol)}).`
    );
  }

  // La suma de los 4 tiempos de comida debe igualar daily_calories cada día.
  for (const day of DAYS) {
    const d = diet.days[day];
    const sum = d.breakfast.calories + d.lunch.calories + d.dinner.calories + d.snack.calories;
    if (Math.abs(sum - daily) > tol) {
      errors.push(
        `${day}: las comidas suman ${Math.round(sum)} kcal pero daily_calories es ${daily} (tolerancia ±${Math.round(tol)}).`
      );
    }
  }

  return errors.length ? { success: false, errors } : { success: true, data: diet };
}

export function validateShoppingList(raw: unknown): ValidationResult<z.infer<typeof shoppingListSchema>> {
  const parsed = shoppingListSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, errors: ['Lista de compras inválida.', ...zodErrorList(parsed.error)] };
  }
  return { success: true, data: parsed.data };
}

/**
 * Valida 3 alternativas de comida (swap-meal): estructura + cercanía de macros
 * y calorías al platillo original. Margen por defecto: ±25 kcal y ±5 g (regla
 * de oro del prompt de swap-meal).
 */
export function validateMealAlternatives(
  raw: unknown,
  target: { calories: number; protein_g: number; carbs_g: number; fat_g: number },
  margins = { kcal: 25, grams: 5 }
): ValidationResult<Meal[]> {
  const parsed = z.array(mealSchema).safeParse(raw);
  if (!parsed.success) {
    return { success: false, errors: ['Alternativas con estructura inválida.', ...zodErrorList(parsed.error)] };
  }
  if (parsed.data.length < 3) {
    return { success: false, errors: ['Se esperaban 3 alternativas.'] };
  }

  const alternatives = parsed.data.slice(0, 3);
  const errors: string[] = [];
  alternatives.forEach((m, i) => {
    if (Math.abs(m.calories - target.calories) > margins.kcal)
      errors.push(`Alternativa ${i + 1}: ${m.calories} kcal fuera de ±${margins.kcal} de ${target.calories}.`);
    if (Math.abs(m.protein_g - target.protein_g) > margins.grams)
      errors.push(`Alternativa ${i + 1}: proteína fuera de ±${margins.grams} g.`);
    if (Math.abs(m.carbs_g - target.carbs_g) > margins.grams)
      errors.push(`Alternativa ${i + 1}: carbohidratos fuera de ±${margins.grams} g.`);
    if (Math.abs(m.fat_g - target.fat_g) > margins.grams)
      errors.push(`Alternativa ${i + 1}: grasas fuera de ±${margins.grams} g.`);
  });

  return errors.length ? { success: false, errors } : { success: true, data: alternatives };
}
