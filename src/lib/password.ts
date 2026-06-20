/**
 * Política de contraseñas — módulo sin dependencias (seguro para el cliente).
 * Es la única fuente de verdad: la usa el esquema zod del servidor
 * (src/lib/validation.ts) y el feedback en vivo del formulario de registro.
 */

export const PASSWORD_MIN = 8;
// bcrypt sólo opera sobre los primeros 72 bytes; topamos para evitar confusión.
export const PASSWORD_MAX = 72;

export interface PasswordRule {
  /** true si la contraseña cumple la regla. */
  test: (pw: string) => boolean;
  /** Etiqueta corta para el checklist del formulario. */
  label: string;
  /** Mensaje de error completo para respuestas del servidor. */
  message: string;
}

export const PASSWORD_RULES: PasswordRule[] = [
  {
    test: (pw) => pw.length >= PASSWORD_MIN,
    label: `Al menos ${PASSWORD_MIN} caracteres`,
    message: `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`,
  },
  {
    test: (pw) => /[A-Za-z]/.test(pw),
    label: 'Al menos una letra',
    message: 'La contraseña debe incluir al menos una letra.',
  },
  {
    test: (pw) => /\d/.test(pw),
    label: 'Al menos un número',
    message: 'La contraseña debe incluir al menos un número.',
  },
];

/** Reglas que la contraseña aún no cumple (vacío = válida). */
export function passwordIssues(pw: string): PasswordRule[] {
  return PASSWORD_RULES.filter((rule) => !rule.test(pw));
}
