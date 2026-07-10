import { describe, it, expect } from 'vitest';
import { localYmd, getWeekStartDate, computeStreak, type StreakRow } from '@/lib/dates';

// Los tests corren con TZ=UTC (ver script "test") → fechas deterministas.

describe('localYmd', () => {
  it('formatea con ceros a la izquierda', () => {
    expect(localYmd(new Date(Date.UTC(2026, 0, 5)))).toBe('2026-01-05');
    expect(localYmd(new Date(Date.UTC(2026, 11, 31)))).toBe('2026-12-31');
  });
});

describe('getWeekStartDate', () => {
  it('devuelve el lunes para un miércoles', () => {
    expect(getWeekStartDate(new Date('2026-06-17T12:00:00Z'))).toBe('2026-06-15');
  });
  it('devuelve el lunes anterior para un domingo', () => {
    expect(getWeekStartDate(new Date('2026-06-21T12:00:00Z'))).toBe('2026-06-15');
  });
  it('un lunes se devuelve a sí mismo', () => {
    expect(getWeekStartDate(new Date('2026-06-15T12:00:00Z'))).toBe('2026-06-15');
  });
});

describe('computeStreak', () => {
  const today = new Date('2026-06-17T12:00:00Z'); // miércoles
  const active = (date: string): StreakRow => ({
    log_date: date,
    workout_completed: true,
    meals_completed: 0,
    water_glasses: 0,
  });

  it('cuenta días activos consecutivos terminando hoy', () => {
    const rows = [active('2026-06-17'), active('2026-06-16'), active('2026-06-15')];
    expect(computeStreak(rows, today)).toBe(3);
  });

  it('no rompe la racha si hoy aún no hay actividad (cuenta desde ayer)', () => {
    const rows = [active('2026-06-16'), active('2026-06-15')];
    expect(computeStreak(rows, today)).toBe(2);
  });

  it('un hueco rompe la racha', () => {
    const rows = [active('2026-06-17'), active('2026-06-15')]; // falta el 16
    expect(computeStreak(rows, today)).toBe(1);
  });

  it('un día sin ninguna actividad no cuenta', () => {
    const rows: StreakRow[] = [
      { log_date: '2026-06-17', workout_completed: false, meals_completed: 0, water_glasses: 0 },
    ];
    expect(computeStreak(rows, today)).toBe(0);
  });

  it('cuenta comidas o agua como actividad', () => {
    const rows: StreakRow[] = [
      { log_date: '2026-06-17', workout_completed: false, meals_completed: 2, water_glasses: 0 },
      { log_date: '2026-06-16', workout_completed: false, meals_completed: 0, water_glasses: 4 },
    ];
    expect(computeStreak(rows, today)).toBe(2);
  });

  it('acepta log_date como Date', () => {
    const rows: StreakRow[] = [active('2026-06-17'), { ...active('x'), log_date: new Date('2026-06-16T08:00:00Z') }];
    expect(computeStreak(rows, today)).toBe(2);
  });

  it('lista vacía → 0', () => {
    expect(computeStreak([], today)).toBe(0);
  });

  // Fase 4A — días con amuleto de racha aplicado
  it('un día con amuleto cuenta como activo y une la racha', () => {
    const rows = [active('2026-06-17'), active('2026-06-15')]; // hueco el 16
    expect(computeStreak(rows, today, ['2026-06-16'])).toBe(3);
  });

  it('un amuleto hoy sostiene la racha sin actividad real', () => {
    const rows = [active('2026-06-16'), active('2026-06-15')];
    expect(computeStreak(rows, today, ['2026-06-17'])).toBe(3);
  });

  it('acepta fechas de amuleto como Date', () => {
    const rows = [active('2026-06-17')];
    expect(computeStreak(rows, today, [new Date('2026-06-16T08:00:00Z')])).toBe(2);
  });

  it('solo amuletos, sin logs → cuentan igual', () => {
    expect(computeStreak([], today, ['2026-06-17', '2026-06-16'])).toBe(2);
  });
});
