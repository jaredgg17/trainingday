/**
 * Helpers de fechas/semana compartidos (extraídos para ser testeables).
 * Aceptan una fecha inyectable para hacer la lógica determinista en tests.
 */

/** Fecha local YYYY-MM-DD (la BD guarda log_date con CURRENT_DATE del servidor). */
export function localYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Lunes de la semana de `now` (por defecto hoy) como YYYY-MM-DD. */
export function getWeekStartDate(now: Date = new Date()): string {
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(now);
  monday.setDate(diff);
  return monday.toISOString().split('T')[0];
}

export interface StreakRow {
  log_date: Date | string;
  workout_completed: boolean;
  meals_completed: number;
  water_glasses: number;
}

/**
 * Racha = días activos consecutivos (entreno, comidas o agua) terminando hoy.
 * Si hoy aún no hay actividad registrada, no se rompe: se cuenta desde ayer.
 *
 * `freezeDates` (Fase 4A): días en los que el usuario aplicó un amuleto de
 * racha; cuentan como activos igual que un día con actividad real. La función
 * sigue siendo pura: recibe las fechas, no consulta la BD.
 */
export function computeStreak(
  rows: StreakRow[],
  today: Date = new Date(),
  freezeDates: Array<Date | string> = []
): number {
  const active = new Set<string>();
  for (const r of rows) {
    const key = r.log_date instanceof Date ? localYmd(r.log_date) : String(r.log_date).slice(0, 10);
    if (r.workout_completed || (r.meals_completed ?? 0) > 0 || (r.water_glasses ?? 0) > 0) {
      active.add(key);
    }
  }
  for (const d of freezeDates) {
    active.add(d instanceof Date ? localYmd(d) : String(d).slice(0, 10));
  }

  const cursor = new Date(today);
  if (!active.has(localYmd(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (active.has(localYmd(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
