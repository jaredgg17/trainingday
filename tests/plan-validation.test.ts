import { describe, it, expect } from 'vitest';
import {
  validateRoutine,
  validateDiet,
  validateMealAlternatives,
  DAYS,
} from '@/lib/plan-validation';

// ---- Builders ----
const restDay = { name: 'Descanso', focus: 'Descanso', duration_minutes: 0, exercises: [] };
const trainDay = {
  name: 'Pecho',
  focus: 'Pecho',
  duration_minutes: 45,
  exercises: [{ name: 'Press de banca', sets: 4, reps: '8-10', rest_seconds: 90, notes: 'x' }],
};

function makeRoutine(overrides: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = {};
  for (const d of DAYS) base[d] = restDay;
  base.lunes = trainDay;
  return { ...base, ...overrides };
}

const meal = (calories: number) => ({ name: `${calories} kcal`, calories, protein_g: 10, carbs_g: 10, fat_g: 10 });

function makeDietDays(sum: { b: number; l: number; d: number; s: number }) {
  const day = { breakfast: meal(sum.b), lunch: meal(sum.l), dinner: meal(sum.d), snack: meal(sum.s) };
  const days: Record<string, unknown> = {};
  for (const d of DAYS) days[d] = day;
  return days;
}

function makeDiet(daily = 2000) {
  return {
    daily_calories: daily,
    // 150*4 + 200*4 + 67*9 = 2003 ≈ 2000 (dentro de ±60)
    macros: { protein_g: 150, carbs_g: 200, fat_g: 67 },
    days: makeDietDays({ b: 500, l: 600, d: 600, s: 300 }),
  };
}

describe('validateRoutine', () => {
  it('acepta una rutina de 7 días coherente', () => {
    const res = validateRoutine(makeRoutine());
    expect(res.success).toBe(true);
  });

  it('rechaza si falta un día', () => {
    const r = makeRoutine();
    delete (r as Record<string, unknown>).domingo;
    expect(validateRoutine(r).success).toBe(false);
  });

  it('rechaza día de descanso (0 min) con ejercicios', () => {
    const r = makeRoutine({ martes: { ...restDay, exercises: trainDay.exercises } });
    expect(validateRoutine(r).success).toBe(false);
  });

  it('rechaza día de entrenamiento sin ejercicios', () => {
    const r = makeRoutine({ lunes: { ...trainDay, exercises: [] } });
    expect(validateRoutine(r).success).toBe(false);
  });
});

describe('validateDiet', () => {
  it('acepta una dieta con matemática coherente', () => {
    expect(validateDiet(makeDiet()).success).toBe(true);
  });

  it('rechaza si las comidas no suman daily_calories', () => {
    const diet = makeDiet();
    diet.days = makeDietDays({ b: 500, l: 600, d: 600, s: 600 }); // 2300 ≠ 2000
    expect(validateDiet(diet).success).toBe(false);
  });

  it('rechaza macros incoherentes con las calorías', () => {
    const diet = makeDiet();
    diet.macros = { protein_g: 50, carbs_g: 50, fat_g: 10 }; // 490 kcal ≠ 2000
    expect(validateDiet(diet).success).toBe(false);
  });

  it('acepta pequeñas diferencias dentro de la tolerancia', () => {
    const diet = makeDiet();
    diet.days = makeDietDays({ b: 500, l: 600, d: 600, s: 330 }); // 2030, dentro de ±60
    expect(validateDiet(diet).success).toBe(true);
  });

  it('rechaza estructura inválida (falta un tiempo de comida)', () => {
    const diet = makeDiet() as Record<string, unknown>;
    (diet.days as Record<string, unknown>).lunes = { breakfast: meal(500), lunch: meal(600), dinner: meal(600) };
    expect(validateDiet(diet).success).toBe(false);
  });
});

describe('validateMealAlternatives', () => {
  const target = { calories: 600, protein_g: 40, carbs_g: 70, fat_g: 15 };
  const close = { name: 'Alt', calories: 605, protein_g: 41, carbs_g: 68, fat_g: 16 };

  it('acepta 3 alternativas dentro del margen', () => {
    expect(validateMealAlternatives([close, close, close], target).success).toBe(true);
  });

  it('rechaza si hay menos de 3', () => {
    expect(validateMealAlternatives([close, close], target).success).toBe(false);
  });

  it('rechaza si una alternativa se aleja en calorías', () => {
    const far = { ...close, calories: 700 };
    expect(validateMealAlternatives([close, close, far], target).success).toBe(false);
  });

  it('rechaza si una alternativa se aleja en macros', () => {
    const far = { ...close, protein_g: 60 };
    expect(validateMealAlternatives([far, close, close], target).success).toBe(false);
  });
});
