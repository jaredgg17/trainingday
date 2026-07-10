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

// ----------------------------------------------------------------------------
// Esquemas estructurales (zod)
// ----------------------------------------------------------------------------

export const mealIngredientSchema = z.object({
  name: z.string().min(1),
  quantity: z.union([z.string(), z.number()]).transform(String).pipe(z.string().min(1)),
});
export type MealIngredient = z.infer<typeof mealIngredientSchema>;

export const mealSchema = z.object({
  name: z.string().min(1),
  calories: z.coerce.number().min(0),
  protein_g: z.coerce.number().min(0),
  carbs_g: z.coerce.number().min(0),
  fat_g: z.coerce.number().min(0),
  ingredients: z.array(mealIngredientSchema).min(1),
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
export type RoutineDay = z.infer<typeof routineDaySchema>;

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

// ----------------------------------------------------------------------------
// Regla de negocio: el "día 1" de un usuario nuevo NUNCA es descanso
// ----------------------------------------------------------------------------

/** Un día es de descanso si dura 0 min o no tiene ejercicios. */
export function isRestDay(day: RoutineDay): boolean {
  return day.duration_minutes === 0 || day.exercises.length === 0;
}

/**
 * Clave de día (lunes…domingo) correspondiente a una fecha.
 * `Date.getDay()` devuelve 0=domingo … 6=sábado; DAYS empieza en lunes.
 */
export function dayKeyFor(date: Date = new Date()): Day {
  return DAYS[(date.getDay() + 6) % 7];
}

/** Día de entrenamiento más próximo hacia adelante (circular) desde `fromKey`. */
function nearestTrainingDay(routine: Routine, fromKey: Day): Day | null {
  const fromIdx = DAYS.indexOf(fromKey);
  for (let offset = 1; offset < DAYS.length; offset++) {
    const day = DAYS[(fromIdx + offset) % DAYS.length];
    if (!isRestDay(routine[day])) return day;
  }
  return null;
}

export interface DayOneResult {
  routine: Routine;
  /** true si se reubicó una sesión para evitar descanso en el día 1. */
  changed: boolean;
  /** Día del que se trajo la sesión de entrenamiento (si hubo cambio). */
  movedFrom: Day | null;
}

/**
 * REGLA ESTRICTA: cuando un usuario es NUEVO, el día en que crea su cuenta
 * (día 1 del plan) NUNCA puede ser un día de descanso.
 *
 * Si la IA asignó descanso en el día 1, adelantamos la sesión de entrenamiento
 * más cercana —ya generada para el perfil del usuario (nivel, objetivo,
 * equipamiento)— al día de hoy, e intercambiamos el descanso al día de donde
 * salió. Así el plan conserva el mismo número de días de entrenamiento y
 * descanso, pero el día 1 siempre tiene ejercicios.
 *
 * No muta la rutina original: devuelve una copia cuando hay cambio.
 */
export function enforceDayOneTraining(routine: Routine, dayOneKey: Day = dayKeyFor()): DayOneResult {
  if (!isRestDay(routine[dayOneKey])) {
    return { routine, changed: false, movedFrom: null };
  }

  const source = nearestTrainingDay(routine, dayOneKey);
  // Plan completamente de descanso (no debería ocurrir tras validateRoutine):
  // no hay sesión que reubicar, devolvemos sin cambios.
  if (!source) return { routine, changed: false, movedFrom: null };

  const next: Routine = { ...routine };
  next[dayOneKey] = routine[source];
  next[source] = routine[dayOneKey];
  return { routine: next, changed: true, movedFrom: source };
}

export function validateDiet(raw: unknown): ValidationResult<z.infer<typeof dietSchema>> {
  const parsed = dietSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, errors: ['Dieta con estructura inválida.', ...zodErrorList(parsed.error)] };
  }
  const diet = parsed.data;
  const errors: string[] = [];

  // Suma REAL de calorías por día (lo que el plan realmente contiene).
  const daySums = DAYS.map((day) => {
    const d = diet.days[day];
    return d.breakfast.calories + d.lunch.calories + d.dinner.calories + d.snack.calories;
  });
  const avg = daySums.reduce((a, b) => a + b, 0) / daySums.length;

  // Sanidad: rango razonable de calorías diarias.
  if (avg < 1000 || avg > 7000) {
    return {
      success: false,
      errors: [`Calorías diarias fuera de rango realista (~${Math.round(avg)} kcal).`],
    };
  }

  // Coherencia INTERNA: ningún día debe desviarse demasiado del resto de la
  // semana (atrapa un día roto o casi vacío). Tolerancia del 12% del promedio.
  const dayTol = Math.max(CAL_TOLERANCE_MIN, avg * 0.12);
  DAYS.forEach((day, i) => {
    if (Math.abs(daySums[i] - avg) > dayTol) {
      errors.push(
        `${day}: ${Math.round(daySums[i])} kcal difiere demasiado del resto de la semana (~${Math.round(avg)} kcal).`
      );
    }
  });
  if (errors.length) return { success: false, errors };

  // Derivamos daily_calories de las comidas reales (en vez del "objetivo" que el
  // modelo a veces no cumple) → el número mostrado siempre es veraz y coherente.
  diet.daily_calories = Math.round(avg);

  // Si los macros declarados no cuadran con esas calorías reales, los derivamos
  // del promedio de macros por día para garantizar coherencia matemática.
  const macroCals = diet.macros.protein_g * 4 + diet.macros.carbs_g * 4 + diet.macros.fat_g * 9;
  if (Math.abs(macroCals - diet.daily_calories) > Math.max(CAL_TOLERANCE_MIN, diet.daily_calories * 0.12)) {
    const totals = DAYS.reduce(
      (acc, day) => {
        const d = diet.days[day];
        for (const slot of [d.breakfast, d.lunch, d.dinner, d.snack]) {
          acc.p += slot.protein_g;
          acc.c += slot.carbs_g;
          acc.f += slot.fat_g;
        }
        return acc;
      },
      { p: 0, c: 0, f: 0 }
    );
    diet.macros = {
      protein_g: Math.round(totals.p / DAYS.length),
      carbs_g: Math.round(totals.c / DAYS.length),
      fat_g: Math.round(totals.f / DAYS.length),
    };
  }

  return { success: true, data: diet };
}

export function validateShoppingList(raw: unknown): ValidationResult<z.infer<typeof shoppingListSchema>> {
  const parsed = shoppingListSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, errors: ['Lista de compras inválida.', ...zodErrorList(parsed.error)] };
  }
  return { success: true, data: parsed.data };
}

/** Normaliza un nombre de ingrediente para comparar (minúsculas, sin espacios extra). */
function normalizeIngredientName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Garantiza que la lista de súper cubra TODOS los ingredientes de las 28
 * comidas de la semana. Cualquier ingrediente que la IA haya omitido en
 * `shopping_list` se agrega automáticamente (categoría "Otros", cantidad
 * tomada de su primera aparición) — así la lista queda completa por
 * construcción, sin depender de que la IA no se le olvide nada.
 */
export function completeShoppingList(diet: Diet, aiShoppingList: ShoppingItem[]): ShoppingItem[] {
  const existingNames = new Set(aiShoppingList.map((item) => normalizeIngredientName(item.ingredient)));
  const result: ShoppingItem[] = [...aiShoppingList];

  for (const day of DAYS) {
    const meals = diet.days[day];
    if (!meals) continue;
    for (const meal of [meals.breakfast, meals.lunch, meals.dinner, meals.snack]) {
      for (const ing of meal?.ingredients ?? []) {
        const key = normalizeIngredientName(ing.name);
        if (!key || existingNames.has(key)) continue;
        existingNames.add(key);
        result.push({
          ingredient: ing.name,
          quantity: ing.quantity,
          category: 'Otros',
          checked: false,
        });
      }
    }
  }

  return result;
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
