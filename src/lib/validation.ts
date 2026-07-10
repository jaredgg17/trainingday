import { z } from 'zod';
import { PASSWORD_MAX, PASSWORD_RULES } from './password';

/**
 * Saneo de texto libre antes de enviarlo al LLM o persistirlo en BD:
 * - elimina caracteres de control (excepto saltos de línea y tabuladores)
 * - colapsa secuencias largas de saltos de línea
 * - recorta espacios y corta a una longitud máxima
 *
 * Mitiga inyección de prompt acotando el tamaño y normalizando el contenido.
 * No es un escape semántico (el contenido sigue siendo "datos del usuario"),
 * pero limita el espacio de ataque junto con los topes de longitud por campo.
 */
export function sanitizeText(input: string, maxLen: number): string {
  let out = '';
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 0;
    // Conserva \t (9), \n (10), ASCII imprimible (32-126) y Unicode >=160
    // (acentos, emoji...). Descarta controles C0/C1 y DEL.
    if (code === 9 || code === 10 || (code >= 32 && code <= 126) || code >= 160) {
      out += ch;
    }
  }
  return out.replace(/\n{3,}/g, '\n\n').trim().slice(0, maxLen);
}

/** Campo de texto libre: rechaza si excede el tope duro y luego sanea/recorta. */
const sanitizedText = (maxLen: number, label: string) =>
  z
    .string()
    .max(maxLen, `${label} es demasiado largo (máx. ${maxLen} caracteres).`)
    .transform((v) => sanitizeText(v, maxLen));

/** String numérico proveniente del formulario, validado dentro de un rango. */
const numericString = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .refine(
      (v) => v !== '' && Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max,
      { message: `${label} fuera de rango (${min}-${max}).` }
    );

/** Devuelve el primer mensaje de error legible de un ZodError. */
export function firstZodError(err: z.ZodError): string {
  return err.issues[0]?.message ?? 'Datos inválidos.';
}

// ----------------------------------------------------------------------------
// Política de contraseñas (reglas en src/lib/password.ts — fuente de verdad)
// ----------------------------------------------------------------------------
export const passwordSchema = z
  .string()
  .max(PASSWORD_MAX, `La contraseña no puede exceder ${PASSWORD_MAX} caracteres.`)
  .superRefine((pw, ctx) => {
    for (const rule of PASSWORD_RULES) {
      if (!rule.test(pw)) ctx.addIssue({ code: 'custom', message: rule.message });
    }
  });

// ----------------------------------------------------------------------------
// Esquemas por endpoint
// ----------------------------------------------------------------------------

export const registerSchema = z.object({
  email: z
    .email('Formato de email inválido.')
    .max(254, 'El email es demasiado largo.')
    .transform((v) => v.toLowerCase().trim()),
  password: passwordSchema,
});

export const forgotPasswordSchema = z.object({
  email: z
    .email('Formato de email inválido.')
    .max(254, 'El email es demasiado largo.')
    .transform((v) => v.toLowerCase().trim()),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, 'Token inválido.').max(128, 'Token inválido.'),
  password: passwordSchema,
});

export const CHAT_MESSAGE_MAX = 1000;
// Últimas N entradas de historial que aceptamos del cliente (acota tokens/costo).
export const CHAT_HISTORY_MAX = 6;

export const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: sanitizedText(CHAT_MESSAGE_MAX, 'El mensaje'),
});

export const chatSchema = z.object({
  message: sanitizedText(CHAT_MESSAGE_MAX, 'El mensaje').refine(
    (v) => v.length > 0,
    'El mensaje no puede estar vacío.'
  ),
  // Aceptamos hasta 50 y recortamos en el servidor a CHAT_HISTORY_MAX.
  history: z.array(chatMessageSchema).max(50).optional().default([]),
});

export const RECALC_REASON_MAX = 500;

export const recalculateSchema = z.object({
  reason: sanitizedText(RECALC_REASON_MAX, 'El motivo').refine(
    (v) => v.length > 0,
    'El motivo es obligatorio.'
  ),
  target: z.enum(['routine', 'diet', 'both']),
});

export const swapMealSchema = z.object({
  mealType: z.string().trim().min(1, 'Tipo de comida requerido.').max(40),
  currentName: sanitizedText(300, 'El nombre del platillo').refine(
    (v) => v.length > 0,
    'El nombre del platillo es obligatorio.'
  ),
  calories: z.number().min(0).max(10000),
  protein_g: z.number().min(0).max(2000),
  carbs_g: z.number().min(0).max(2000),
  fat_g: z.number().min(0).max(2000),
});

export const onboardingSchema = z
  .object({
    age: numericString(13, 120, 'La edad'),
    gender: z.enum(['male', 'female', 'other']),
    heightCm: numericString(80, 260, 'La estatura'),
    weightKg: numericString(30, 400, 'El peso'),
    activityLevel: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']),
    trainingLocation: z.enum(['home', 'gym']),
    weeklyTimeHours: numericString(1, 60, 'El tiempo semanal'),
    mainGoal: z.enum(['lose_weight', 'gain_muscle', 'maintain', 'endurance']),
    targetWeightLoss: z.string().trim().max(8).optional().default(''),
    dietaryPreferences: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
    dietaryCustom: sanitizedText(60, 'La preferencia personalizada').optional().default(''),
    medicalRestrictions: sanitizedText(500, 'Las restricciones médicas').optional().default(''),
    // ── Fase 2: onboarding extendido (todos opcionales; tolerantes a '' para
    //    no romper el contrato OnboardingFormData ni 400ear con campos sin elegir).
    firstName: sanitizedText(50, 'El nombre').refine((v) => v.length > 0, 'El nombre es obligatorio.'),
    lastName: sanitizedText(50, 'El apellido').refine((v) => v.length > 0, 'El apellido es obligatorio.'),
    jobType: z.enum(['sedentary', 'light', 'active']).or(z.literal('')).optional().default(''),
    sleepHours: z.coerce.number().int().min(4).max(10).optional().default(7),
    stressLevel: z.coerce.number().int().min(1).max(5).optional().default(3),
    mealsPerDayHabit: z.coerce.number().int().min(2).max(6).optional().default(3),
    dietType: z
      .enum(['omnivore', 'vegetarian', 'vegan', 'gluten_free', 'lactose_free'])
      .or(z.literal(''))
      .optional()
      .default(''),
    foodRestrictions: sanitizedText(200, 'Las restricciones alimentarias').optional().default(''),
    supplements: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
    equipment: z.enum(['full_gym', 'dumbbells', 'bodyweight']).or(z.literal('')).optional().default(''),
    experienceLevel: z
      .enum(['beginner', 'intermediate', 'advanced'])
      .or(z.literal(''))
      .optional()
      .default(''),
    physicalLimitations: sanitizedText(200, 'Las limitaciones físicas').optional().default(''),
    weeklyWeightGoalKg: z.enum(['0.25', '0.50', '0.75', '1.00']).or(z.literal('')).optional().default(''),
    // Consentimiento explícito (disclaimer médico + términos) obligatorio.
    consent: z.literal(true, { message: 'Debes aceptar el aviso médico y los términos.' }),
  })
  .refine(
    (d) => d.mainGoal !== 'lose_weight' || (d.targetWeightLoss !== '' && Number(d.targetWeightLoss) > 0),
    { message: 'Indica un objetivo de pérdida de peso válido.', path: ['targetWeightLoss'] }
  );

// ----------------------------------------------------------------------------
// Aperitivos (macros + catálogo colaborativo de productos)
// ----------------------------------------------------------------------------

/** Código de barras: solo dígitos, 8–14 (EAN-8 … GTIN-14). */
export const barcodeSchema = z
  .string()
  .trim()
  .regex(/^\d{8,14}$/, 'Código de barras inválido (8 a 14 dígitos).');

/** Nutrientes por 100 g. Topes físicos razonables, todos ≥ 0. */
export const per100gSchema = z.object({
  calories: z.number().min(0, 'Las calorías no pueden ser negativas.').max(1000, 'Calorías fuera de rango.'),
  protein_g: z.number().min(0, 'La proteína no puede ser negativa.').max(100, 'Proteína fuera de rango (máx. 100 g/100 g).'),
  carbs_g: z.number().min(0, 'Los carbos no pueden ser negativos.').max(100, 'Carbos fuera de rango (máx. 100 g/100 g).'),
  fat_g: z.number().min(0, 'La grasa no puede ser negativa.').max(100, 'Grasa fuera de rango (máx. 100 g/100 g).'),
});

export const FOOD_NAME_MAX = 200;

export const BRAND_MAX = 120;
export const SERVING_SIZE_MAX = 5000;

/**
 * Entrada para crear un producto en el catálogo colaborativo (Fase 2).
 * Los strings se sanean/recortan; los nutrientes son por 100 g y ≥ 0.
 */
export const createFoodProductSchema = z.object({
  barcode: barcodeSchema,
  name: sanitizedText(FOOD_NAME_MAX, 'El nombre').refine((v) => v.length > 0, 'El nombre es obligatorio.'),
  brand: sanitizedText(BRAND_MAX, 'La marca').optional().default(''),
  servingSizeG: z
    .number()
    .min(0, 'El tamaño de porción no puede ser negativo.')
    .max(SERVING_SIZE_MAX, 'Tamaño de porción fuera de rango.')
    .nullish(),
  per100g: per100gSchema,
});

/** Entrada para registrar un aperitivo en el día. */
export const addFoodLogSchema = z.object({
  productId: z.uuid('Producto inválido.').nullish(),
  name: sanitizedText(FOOD_NAME_MAX, 'El nombre').refine((v) => v.length > 0, 'El nombre es obligatorio.'),
  quantityG: z.number().positive('La cantidad debe ser mayor a 0.').max(5000, 'Cantidad demasiado grande.'),
  per100g: per100gSchema,
});

/** Entrada para editar la identidad del usuario (nombre y apellido). */
export const updateProfileSchema = z.object({
  firstName: sanitizedText(50, 'El nombre').refine((v) => v.length > 0, 'El nombre es obligatorio.'),
  lastName: sanitizedText(50, 'El apellido').refine((v) => v.length > 0, 'El apellido es obligatorio.'),
});

/** Entrada para la frase motivacional del share card (achievement overlay). */
export const motivationalQuoteSchema = z.object({
  achievementType: z.enum(['day_complete', 'pr_broken']),
  streakDays: z.coerce.number().int().min(0).max(100_000),
  // Texto libre que viaja al LLM → saneado y acotado (anti inyección de prompt).
  workoutFocus: sanitizedText(120, 'El enfoque de entrenamiento').optional().default(''),
  prExercise: sanitizedText(120, 'El ejercicio').optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type ChatInput = z.infer<typeof chatSchema>;
export type RecalculateInput = z.infer<typeof recalculateSchema>;
export type SwapMealInput = z.infer<typeof swapMealSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type AddFoodLogInput = z.infer<typeof addFoodLogSchema>;
export type CreateFoodProductInput = z.infer<typeof createFoodProductSchema>;
