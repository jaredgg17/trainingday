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
    // Consentimiento explícito (disclaimer médico + términos) obligatorio.
    consent: z.literal(true, { message: 'Debes aceptar el aviso médico y los términos.' }),
  })
  .refine(
    (d) => d.mainGoal !== 'lose_weight' || (d.targetWeightLoss !== '' && Number(d.targetWeightLoss) > 0),
    { message: 'Indica un objetivo de pérdida de peso válido.', path: ['targetWeightLoss'] }
  );

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type ChatInput = z.infer<typeof chatSchema>;
export type RecalculateInput = z.infer<typeof recalculateSchema>;
export type SwapMealInput = z.infer<typeof swapMealSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
