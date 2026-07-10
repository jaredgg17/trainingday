import { describe, it, expect } from 'vitest';
import {
  sanitizeText,
  registerSchema,
  chatSchema,
  recalculateSchema,
  swapMealSchema,
  onboardingSchema,
} from '@/lib/validation';
import { passwordIssues } from '@/lib/password';

describe('sanitizeText', () => {
  it('elimina caracteres de control pero conserva tab y salto de línea', () => {
    const withControls = 'a' + String.fromCharCode(0) + 'b' + String.fromCharCode(7) + 'c';
    expect(sanitizeText(withControls, 100)).toBe('abc');
    expect(sanitizeText('a\tb\nc', 100)).toBe('a\tb\nc');
  });
  it('colapsa saltos de línea repetidos y recorta espacios', () => {
    expect(sanitizeText('a\n\n\n\n\nb', 100)).toBe('a\n\nb');
    expect(sanitizeText('  hola  ', 100)).toBe('hola');
  });
  it('trunca a la longitud máxima', () => {
    expect(sanitizeText('abcdef', 3)).toBe('abc');
  });
  it('conserva acentos y Unicode', () => {
    expect(sanitizeText('niño 💪', 100)).toBe('niño 💪');
  });
});

describe('registerSchema', () => {
  it('acepta credenciales válidas y normaliza el email a minúsculas', () => {
    const res = registerSchema.safeParse({ email: 'User@Example.COM', password: 'abcd1234' });
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.email).toBe('user@example.com');
  });
  it('rechaza contraseña sin número', () => {
    expect(registerSchema.safeParse({ email: 'a@b.com', password: 'abcdefgh' }).success).toBe(false);
  });
  it('rechaza contraseña sin letra', () => {
    expect(registerSchema.safeParse({ email: 'a@b.com', password: '12345678' }).success).toBe(false);
  });
  it('rechaza contraseña corta', () => {
    expect(registerSchema.safeParse({ email: 'a@b.com', password: 'abc123' }).success).toBe(false);
  });
  it('rechaza email inválido', () => {
    expect(registerSchema.safeParse({ email: 'no-es-email', password: 'abcd1234' }).success).toBe(false);
  });
});

describe('passwordIssues', () => {
  it('lista reglas incumplidas', () => {
    expect(passwordIssues('abcd1234')).toHaveLength(0);
    expect(passwordIssues('abc').length).toBeGreaterThan(0);
  });
});

describe('chatSchema', () => {
  it('acepta un mensaje y aplica history por defecto', () => {
    const res = chatSchema.safeParse({ message: 'hola coach' });
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.history).toEqual([]);
  });
  it('rechaza mensaje vacío', () => {
    expect(chatSchema.safeParse({ message: '   ' }).success).toBe(false);
  });
  it('rechaza historial demasiado largo', () => {
    const history = Array.from({ length: 51 }, () => ({ role: 'user', content: 'x' }));
    expect(chatSchema.safeParse({ message: 'hola', history }).success).toBe(false);
  });
});

describe('recalculateSchema', () => {
  it('acepta motivo y target válidos', () => {
    expect(recalculateSchema.safeParse({ reason: 'me lesioné el hombro', target: 'both' }).success).toBe(true);
  });
  it('rechaza target inválido', () => {
    expect(recalculateSchema.safeParse({ reason: 'algo', target: 'xx' }).success).toBe(false);
  });
  it('rechaza motivo vacío', () => {
    expect(recalculateSchema.safeParse({ reason: '   ', target: 'diet' }).success).toBe(false);
  });
});

describe('swapMealSchema', () => {
  const ok = { mealType: 'Comida', currentName: 'Pollo con arroz', calories: 600, protein_g: 40, carbs_g: 70, fat_g: 15 };
  it('acepta valores válidos', () => {
    expect(swapMealSchema.safeParse(ok).success).toBe(true);
  });
  it('rechaza calorías negativas', () => {
    expect(swapMealSchema.safeParse({ ...ok, calories: -1 }).success).toBe(false);
  });
  it('rechaza mealType vacío', () => {
    expect(swapMealSchema.safeParse({ ...ok, mealType: '' }).success).toBe(false);
  });
});

describe('onboardingSchema', () => {
  const base = {
    firstName: 'Ana',
    lastName: 'Pérez',
    age: '28',
    gender: 'male',
    heightCm: '178',
    weightKg: '80',
    activityLevel: 'moderate',
    trainingLocation: 'gym',
    weeklyTimeHours: '6',
    mainGoal: 'gain_muscle',
    consent: true,
  };
  it('acepta un perfil válido', () => {
    expect(onboardingSchema.safeParse(base).success).toBe(true);
  });
  it('rechaza si falta el consentimiento', () => {
    expect(onboardingSchema.safeParse({ ...base, consent: false }).success).toBe(false);
  });
  it('exige targetWeightLoss cuando la meta es perder peso', () => {
    expect(onboardingSchema.safeParse({ ...base, mainGoal: 'lose_weight' }).success).toBe(false);
    expect(
      onboardingSchema.safeParse({ ...base, mainGoal: 'lose_weight', targetWeightLoss: '5' }).success
    ).toBe(true);
  });
  it('rechaza edad fuera de rango', () => {
    expect(onboardingSchema.safeParse({ ...base, age: '5' }).success).toBe(false);
  });
  it('rechaza enum inválido', () => {
    expect(onboardingSchema.safeParse({ ...base, gender: 'x' }).success).toBe(false);
  });
});
