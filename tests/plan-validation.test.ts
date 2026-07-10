import { describe, it, expect } from 'vitest';
import {
  validateRoutine,
  validateDiet,
  validateMealAlternatives,
  completeShoppingList,
  enforceDayOneTraining,
  dayKeyFor,
  isRestDay,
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

const meal = (calories: number) => ({
  name: `${calories} kcal`,
  calories,
  protein_g: 10,
  carbs_g: 10,
  fat_g: 10,
  ingredients: [{ name: `Ingrediente ${calories}`, quantity: '100g' }],
});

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

describe('dayKeyFor', () => {
  it('mapea getDay() (0=domingo) a la clave en español', () => {
    expect(dayKeyFor(new Date('2026-06-29T12:00:00'))).toBe('lunes'); // lunes
    expect(dayKeyFor(new Date('2026-06-30T12:00:00'))).toBe('martes');
    expect(dayKeyFor(new Date('2026-07-04T12:00:00'))).toBe('sabado');
    expect(dayKeyFor(new Date('2026-07-05T12:00:00'))).toBe('domingo'); // domingo
  });
});

describe('enforceDayOneTraining (usuario nuevo: día 1 nunca descansa)', () => {
  it('deja la rutina intacta si el día 1 ya es de entrenamiento', () => {
    const r = makeRoutine();
    const res = enforceDayOneTraining(r as never, 'lunes');
    expect(res.changed).toBe(false);
    expect(res.movedFrom).toBeNull();
    expect(res.routine).toBe(r); // misma referencia, sin copia
  });

  it('reubica la sesión más cercana cuando el día 1 es descanso', () => {
    const r = makeRoutine(); // solo lunes entrena
    const res = enforceDayOneTraining(r as never, 'martes');
    expect(res.changed).toBe(true);
    expect(res.movedFrom).toBe('lunes');
    expect(isRestDay(res.routine.martes)).toBe(false); // día 1 ahora entrena
    expect(res.routine.martes.exercises.length).toBeGreaterThan(0);
    expect(isRestDay(res.routine.lunes)).toBe(true); // el descanso se movió allí
  });

  it('prefiere el día de entrenamiento más próximo hacia adelante', () => {
    const r = makeRoutine({ martes: trainDay, viernes: trainDay }); // lunes/martes/viernes entrenan
    const res = enforceDayOneTraining(r as never, 'miercoles');
    expect(res.changed).toBe(true);
    expect(res.movedFrom).toBe('viernes'); // el más próximo hacia adelante desde miércoles
  });

  it('no muta la rutina original', () => {
    const r = makeRoutine();
    const res = enforceDayOneTraining(r as never, 'martes');
    expect(isRestDay((r as Record<string, never>).martes)).toBe(true); // original sin cambios
    expect(res.routine).not.toBe(r);
  });

  it('no cambia nada si toda la semana es descanso', () => {
    const allRest: Record<string, unknown> = {};
    for (const d of DAYS) allRest[d] = restDay;
    const res = enforceDayOneTraining(allRest as never, 'lunes');
    expect(res.changed).toBe(false);
  });

  it('el resultado sigue pasando validateRoutine', () => {
    const r = makeRoutine();
    const res = enforceDayOneTraining(r as never, 'martes');
    expect(validateRoutine(res.routine).success).toBe(true);
  });
});

describe('validateDiet', () => {
  it('acepta una dieta coherente', () => {
    const res = validateDiet(makeDiet());
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.daily_calories).toBe(2000);
  });

  it('deriva daily_calories de las comidas reales (no del objetivo del modelo)', () => {
    const diet = makeDiet(); // daily_calories declarado = 2000
    diet.days = makeDietDays({ b: 500, l: 600, d: 600, s: 600 }); // pero suman 2300 cada día
    const res = validateDiet(diet);
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.daily_calories).toBe(2300); // se normaliza al real
  });

  it('deriva los macros cuando son incoherentes con las comidas', () => {
    const diet = makeDiet();
    diet.macros = { protein_g: 50, carbs_g: 50, fat_g: 10 }; // muy fuera (490 kcal)
    const res = validateDiet(diet);
    expect(res.success).toBe(true);
    // Cada día tiene 4 comidas × 10g → macros derivados = 40/40/40.
    if (res.success) expect(res.data.macros.protein_g).toBe(40);
  });

  it('rechaza si un día difiere demasiado del resto de la semana', () => {
    const diet = makeDiet();
    const days = makeDietDays({ b: 500, l: 600, d: 600, s: 300 }) as Record<string, unknown>;
    days.domingo = { breakfast: meal(1000), lunch: meal(1000), dinner: meal(1000), snack: meal(1000) }; // 4000
    diet.days = days as typeof diet.days;
    expect(validateDiet(diet).success).toBe(false);
  });

  it('rechaza calorías fuera de rango realista', () => {
    const diet = makeDiet();
    diet.days = makeDietDays({ b: 50, l: 50, d: 50, s: 50 }); // 200 kcal/día
    expect(validateDiet(diet).success).toBe(false);
  });

  it('rechaza estructura inválida (falta un tiempo de comida)', () => {
    const diet = makeDiet() as Record<string, unknown>;
    (diet.days as Record<string, unknown>).lunes = { breakfast: meal(500), lunch: meal(600), dinner: meal(600) };
    expect(validateDiet(diet).success).toBe(false);
  });
});

describe('validateMealAlternatives', () => {
  const target = { calories: 600, protein_g: 40, carbs_g: 70, fat_g: 15 };
  const close = {
    name: 'Alt',
    calories: 605,
    protein_g: 41,
    carbs_g: 68,
    fat_g: 16,
    ingredients: [{ name: 'Tilapia', quantity: '200g' }],
  };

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

describe('completeShoppingList', () => {
  it('agrega los ingredientes de las 28 comidas que faltan en la lista de la IA', () => {
    const res = validateDiet(makeDiet());
    expect(res.success).toBe(true);
    if (!res.success) return;
    const completed = completeShoppingList(res.data, []);
    // makeDiet reparte 500/600/600/300 kcal → 3 ingredientes únicos (600 se repite).
    expect(completed.map((i) => i.ingredient).sort()).toEqual([
      'Ingrediente 300',
      'Ingrediente 500',
      'Ingrediente 600',
    ]);
    expect(completed.every((i) => i.category === 'Otros' && i.checked === false)).toBe(true);
  });

  it('no duplica ingredientes ya presentes (comparación sin distinguir mayúsculas)', () => {
    const res = validateDiet(makeDiet());
    if (!res.success) return;
    const ai = [{ ingredient: 'ingrediente 500', quantity: '1kg', category: 'Proteínas', checked: false }];
    const completed = completeShoppingList(res.data, ai);
    expect(completed.filter((i) => i.ingredient.toLowerCase() === 'ingrediente 500')).toHaveLength(1);
    // conserva la entrada de la IA + agrega los 2 ingredientes faltantes
    expect(completed).toHaveLength(3);
  });
});
