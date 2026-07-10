// Helpers del Contrato Semanal (puros, compartidos por server actions y UI).
//
// Modelo unificado: `goalValue` es SIEMPRE el número de días objetivo (1-7).
// Cada tipo define qué cuenta como "día logrado":
//   - train_days   → ese día se completó el entrenamiento
//   - water_streak → ese día se bebió ≥ 2.0 L de agua
//   - meals_streak → ese día se completaron las 4 comidas
// Así los tres contratos se muestran igual en el widget ("X / Y días").

import type { ContractGoalType } from '@/types/dashboard';

/** water_glasses se almacena en unidades de 0.25 L → 8 unidades = 2.0 L. */
export const WATER_DAY_THRESHOLD_GLASSES = 8;
/** Comidas completas en un día (desayuno, almuerzo, cena, snack). */
export const MEALS_DAY_THRESHOLD = 4;

export const CONTRACT_GOAL_TYPES: ContractGoalType[] = ['train_days', 'water_streak', 'meals_streak'];

/** Días de la semana empezando en lunes (claves usadas en routine/diet data). */
export const DAY_KEYS_MON_FIRST = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

export const DAY_LABELS_SHORT: Record<string, string> = {
  lunes: 'Lun',
  martes: 'Mar',
  miercoles: 'Mié',
  jueves: 'Jue',
  viernes: 'Vie',
  sabado: 'Sáb',
  domingo: 'Dom',
};

/** Etiqueta legible del objetivo, p. ej. "Entrena 4 días esta semana". */
export function describeContract(goalType: ContractGoalType, goalValue: number): string {
  const dias = `${goalValue} ${goalValue === 1 ? 'día' : 'días'}`;
  switch (goalType) {
    case 'train_days':
      return `Entrena ${dias} esta semana`;
    case 'water_streak':
      return `Bebe ≥ 2 L de agua ${dias}`;
    case 'meals_streak':
      return `Completa tus comidas ${dias}`;
  }
}

export const CONTRACT_OPTION_LABELS: Record<ContractGoalType, string> = {
  train_days: 'Entrenar',
  water_streak: 'Hidratarte',
  meals_streak: 'Comer completo',
};

/** Lunes 00:00 (hora local) de la semana a la que pertenece `date`. */
export function getMondayOf(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay(); // 0 dom … 6 sáb
  d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow));
  return d;
}

export interface DailyLogRow {
  workout_completed: boolean;
  water_glasses: number;
  meals_completed: number;
}

/** Indica si un día concreto cuenta como logrado para el tipo de objetivo. */
export function isDayAchieved(goalType: ContractGoalType, row: DailyLogRow): boolean {
  switch (goalType) {
    case 'train_days':
      return Boolean(row.workout_completed);
    case 'water_streak':
      return (row.water_glasses ?? 0) >= WATER_DAY_THRESHOLD_GLASSES;
    case 'meals_streak':
      return (row.meals_completed ?? 0) >= MEALS_DAY_THRESHOLD;
  }
}
