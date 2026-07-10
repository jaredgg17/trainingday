import { describe, it, expect } from 'vitest';
import { localYmd } from '@/lib/dates';
import {
  getMondayOf,
  isDayAchieved,
  describeContract,
  WATER_DAY_THRESHOLD_GLASSES,
  MEALS_DAY_THRESHOLD,
} from '@/lib/contracts';

// Tests con TZ=UTC (ver script "test") → fechas deterministas.

describe('getMondayOf', () => {
  it('un miércoles devuelve el lunes de su semana', () => {
    expect(localYmd(getMondayOf(new Date('2026-06-17T12:00:00Z')))).toBe('2026-06-15');
  });
  it('un domingo devuelve el lunes anterior', () => {
    expect(localYmd(getMondayOf(new Date('2026-06-21T12:00:00Z')))).toBe('2026-06-15');
  });
  it('un lunes se devuelve a sí mismo', () => {
    expect(localYmd(getMondayOf(new Date('2026-06-15T12:00:00Z')))).toBe('2026-06-15');
  });
});

describe('isDayAchieved', () => {
  const base = { workout_completed: false, water_glasses: 0, meals_completed: 0 };

  it('train_days requiere entrenamiento completado', () => {
    expect(isDayAchieved('train_days', { ...base, workout_completed: true })).toBe(true);
    expect(isDayAchieved('train_days', base)).toBe(false);
  });

  it('water_streak requiere alcanzar el umbral de agua', () => {
    expect(isDayAchieved('water_streak', { ...base, water_glasses: WATER_DAY_THRESHOLD_GLASSES })).toBe(true);
    expect(isDayAchieved('water_streak', { ...base, water_glasses: WATER_DAY_THRESHOLD_GLASSES - 1 })).toBe(false);
  });

  it('meals_streak requiere completar todas las comidas', () => {
    expect(isDayAchieved('meals_streak', { ...base, meals_completed: MEALS_DAY_THRESHOLD })).toBe(true);
    expect(isDayAchieved('meals_streak', { ...base, meals_completed: MEALS_DAY_THRESHOLD - 1 })).toBe(false);
  });
});

describe('describeContract', () => {
  it('singulariza correctamente', () => {
    expect(describeContract('train_days', 1)).toContain('1 día');
    expect(describeContract('train_days', 4)).toContain('4 días');
  });
});
