// Progresión de cargas inteligente (matemática simple, sin IA).
//
// Reglas (comparando la última sesión registrada con las series objetivo):
//   - completó todas las series  → sube 2.5 kg (o +1 rep si es peso corporal)
//   - completó ≥ 2/3 de series   → mantiene el mismo peso/reps
//   - completó < 2/3 de series   → baja 2.5 kg (o -1 rep)
//   - sin historial              → sin recomendación de peso (null)

import type { ExerciseRecommendation } from '@/types/dashboard';

const WEIGHT_STEP_KG = 2.5;

/** Extrae las reps objetivo de un rango tipo "8-12" → 8 (cota inferior). */
export function parseTargetReps(reps: string): number {
  const match = String(reps).match(/\d+/);
  const n = match ? parseInt(match[0], 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 8;
}

export interface LastSessionLog {
  weightKg: number | null;
  repsAchieved: number;
  setsCompleted: number;
}

/**
 * Calcula la recomendación para un ejercicio a partir de su última sesión.
 * `lastLog` es null si no hay historial previo.
 */
export function computeRecommendation(
  exerciseName: string,
  targetSets: number,
  reps: string,
  lastLog: LastSessionLog | null,
): ExerciseRecommendation {
  if (!lastLog) {
    return {
      exerciseName,
      recommendedWeightKg: null,
      recommendedReps: parseTargetReps(reps),
      lastWeightKg: null,
      lastRepsAchieved: 0,
      isProgressionWeek: false,
    };
  }

  const sets = Math.max(targetSets, 1);
  const ratio = lastLog.setsCompleted / sets;
  const isBodyweight = lastLog.weightKg == null;

  // 'up' | 'hold' | 'down'
  const trend: 'up' | 'hold' | 'down' = ratio >= 1 ? 'up' : ratio >= 2 / 3 ? 'hold' : 'down';

  let recommendedWeightKg: number | null;
  let recommendedReps: number;

  if (isBodyweight) {
    recommendedWeightKg = null;
    recommendedReps =
      trend === 'up'
        ? lastLog.repsAchieved + 1
        : trend === 'down'
          ? Math.max(1, lastLog.repsAchieved - 1)
          : lastLog.repsAchieved;
  } else {
    const base = lastLog.weightKg ?? 0;
    recommendedWeightKg =
      trend === 'up'
        ? base + WEIGHT_STEP_KG
        : trend === 'down'
          ? Math.max(0, base - WEIGHT_STEP_KG)
          : base;
    recommendedReps = lastLog.repsAchieved || parseTargetReps(reps);
  }

  return {
    exerciseName,
    recommendedWeightKg,
    recommendedReps,
    lastWeightKg: lastLog.weightKg,
    lastRepsAchieved: lastLog.repsAchieved,
    isProgressionWeek: trend === 'up',
  };
}
