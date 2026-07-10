import { describe, it, expect } from 'vitest';
import { parseTargetReps, computeRecommendation } from '@/lib/progression';

describe('parseTargetReps', () => {
  it('toma la cota inferior de un rango', () => {
    expect(parseTargetReps('8-12')).toBe(8);
  });
  it('acepta un número simple', () => {
    expect(parseTargetReps('10')).toBe(10);
  });
  it('usa 8 por defecto si no hay número', () => {
    expect(parseTargetReps('al fallo')).toBe(8);
  });
});

describe('computeRecommendation', () => {
  it('sin historial → sin recomendación de peso', () => {
    const rec = computeRecommendation('Press', 3, '8-12', null);
    expect(rec.recommendedWeightKg).toBeNull();
    expect(rec.isProgressionWeek).toBe(false);
    expect(rec.recommendedReps).toBe(8);
  });

  it('completó todas las series → sube 2.5 kg', () => {
    const rec = computeRecommendation('Press', 3, '8-12', {
      weightKg: 60,
      repsAchieved: 10,
      setsCompleted: 3,
    });
    expect(rec.recommendedWeightKg).toBe(62.5);
    expect(rec.isProgressionWeek).toBe(true);
    expect(rec.lastWeightKg).toBe(60);
  });

  it('completó 2 de 3 series → mantiene el peso', () => {
    const rec = computeRecommendation('Press', 3, '8-12', {
      weightKg: 60,
      repsAchieved: 8,
      setsCompleted: 2,
    });
    expect(rec.recommendedWeightKg).toBe(60);
    expect(rec.isProgressionWeek).toBe(false);
  });

  it('completó menos de 2/3 → baja 2.5 kg', () => {
    const rec = computeRecommendation('Press', 3, '8-12', {
      weightKg: 60,
      repsAchieved: 5,
      setsCompleted: 1,
    });
    expect(rec.recommendedWeightKg).toBe(57.5);
    expect(rec.isProgressionWeek).toBe(false);
  });

  it('peso corporal con todas las series → +1 rep', () => {
    const rec = computeRecommendation('Dominadas', 3, '8-12', {
      weightKg: null,
      repsAchieved: 10,
      setsCompleted: 3,
    });
    expect(rec.recommendedWeightKg).toBeNull();
    expect(rec.recommendedReps).toBe(11);
    expect(rec.isProgressionWeek).toBe(true);
  });

  it('nunca recomienda peso negativo', () => {
    const rec = computeRecommendation('Press', 3, '8', {
      weightKg: 1,
      repsAchieved: 2,
      setsCompleted: 0,
    });
    expect(rec.recommendedWeightKg).toBe(0);
  });
});
