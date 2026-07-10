/**
 * Constantes puras de la Liga (Fase 4B) — sin acceso a BD ni red.
 *
 * Viven aparte de `@/lib/league` (que importa el pool de PostgreSQL) para poder
 * reutilizarse desde componentes cliente (p. ej. el modal de Reglas de Liga) sin
 * arrastrar `pg` al bundle del navegador. `@/lib/league` las re-exporta, así que
 * el código de servidor puede seguir importándolas desde ahí.
 */

import type { XpEventType } from '@/types/dashboard';

/** XP que otorga cada tipo de evento (una vez por día por usuario). */
export const XP_RULES = {
  workout: 50, // entrenamiento del día completado
  macros: 30, // día sin pasarte de ningún macro (ver earnedMacroXp)
  water: 20, // meta de agua cumplida (≥ 2.0 L)
  streak_bonus: 5, // por cada día consecutivo de racha activa
} as const;

/**
 * Texto de la acción concreta que otorga cada tipo de XP. El bonus de racha se
 * gana automáticamente (no es una acción directa); la UI lo marca como tal.
 */
export const XP_ACTION_LABELS: Record<XpEventType, string> = {
  workout: 'Completa tu entrenamiento de hoy',
  macros: 'Cierra tus comidas sin pasarte de tus macros',
  water: 'Cumple tu meta de agua (2 L)',
  streak_bonus: 'Mantén tu racha activa',
  // El bono del cofre no es una acción directa de la guía Top 1 (getTopGuidanceData
  // solo itera sobre XP_RULES, que no incluye chest_bonus); presente por el Record.
  chest_bonus: 'Abre tu cofre de recuperación',
};
