'use client';

import { useState } from 'react';
import { Dumbbell, Moon, Utensils, Flame, X, ExternalLink } from 'lucide-react';
import type { WorkoutDay, DietDay } from '@/types/dashboard';

// ─── Day ordering & labels ───────────────────────────────────────────────────

const DAYS_ORDERED = [
  'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo',
] as const;
type DayKey = typeof DAYS_ORDERED[number];

const DAY_SHORT: Record<DayKey, string> = {
  lunes: 'LUN', martes: 'MAR', miercoles: 'MIÉ',
  jueves: 'JUE', viernes: 'VIE', sabado: 'SÁB', domingo: 'DOM',
};
const DAY_FULL: Record<DayKey, string> = {
  lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles',
  jueves: 'Jueves', viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo',
};

function getTomorrowKey(todayKey: string): string {
  const idx = DAYS_ORDERED.indexOf(todayKey as DayKey);
  return idx === -1 ? '' : DAYS_ORDERED[(idx + 1) % 7];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getDayCalories(dietDay: DietDay | null | undefined): number {
  if (!dietDay) return 0;
  return (
    (dietDay.breakfast?.calories ?? 0) +
    (dietDay.lunch?.calories ?? 0) +
    (dietDay.dinner?.calories ?? 0) +
    (dietDay.snack?.calories ?? 0)
  );
}

function shortIngredient(name: string): string {
  const part = name.split('+')[0].trim();
  const clean = part.replace(/^\d+[gml]?\s+(de\s+)?/i, '').trim();
  return clean.length > 30 ? `${clean.slice(0, 28)}…` : clean;
}

function buildGoogleSearchUrl(name: string): string {
  return `https://www.google.com/search?q=como+hacer+ejercicio+${encodeURIComponent(name)}+ejecucion+video`;
}

// ─── Meal config for modal ────────────────────────────────────────────────────

const MEAL_CONFIG: {
  key: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  tag: string;
  tagClass: string;
}[] = [
  { key: 'breakfast', tag: 'DESAYUNO',     tagClass: 'bg-amber-500/15 text-amber-400 border-amber-500/20' },
  { key: 'lunch',     tag: 'COMIDA',       tagClass: 'bg-lime-400/15 text-lime-400 border-lime-400/20'   },
  { key: 'dinner',    tag: 'CENA',         tagClass: 'bg-indigo-400/15 text-indigo-400 border-indigo-400/20' },
  { key: 'snack',     tag: 'SNACKS/EXTRAS',tagClass: 'bg-pink-400/15 text-pink-400 border-pink-400/20'   },
];

// ─── Day detail modal ─────────────────────────────────────────────────────────

function DayDetailModal({
  dayKey,
  workout,
  dietDay,
  onClose,
}: {
  dayKey: DayKey;
  workout: WorkoutDay | null | undefined;
  dietDay: DietDay | null | undefined;
  onClose: () => void;
}) {
  const isRestDay = !workout || workout.exercises.length === 0;
  const dayCals = getDayCalories(dietDay);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 flex min-h-screen items-start justify-center p-4 py-8">
        <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden">

          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800 bg-slate-950/95 backdrop-blur-sm">
            <div>
              <p className="text-xs font-bold tracking-widest text-slate-500 uppercase">
                Detalle del día
              </p>
              <h2 className="text-lg font-black text-white mt-0.5">{DAY_FULL[dayKey]}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-400 hover:text-white transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-6">

            {/* Workout section */}
            <section>
              <p className="text-xs font-bold tracking-widest text-lime-400 uppercase mb-3">
                Entrenamiento
              </p>
              {isRestDay ? (
                <div className="flex items-center gap-2 rounded-xl bg-slate-800/60 px-4 py-3">
                  <Moon size={14} className="text-slate-500" />
                  <span className="text-sm text-slate-400">Día de descanso</span>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 bg-lime-400/5 border-b border-slate-800">
                    <div>
                      <p className="text-sm font-black text-white">{workout!.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {workout!.focus} • {workout!.duration_minutes} min
                      </p>
                    </div>
                    <span className="text-xs font-bold text-lime-400">
                      {workout!.exercises.length} ejerc.
                    </span>
                  </div>
                  <ul className="divide-y divide-slate-800/60">
                    {workout!.exercises.map((ex, i) => (
                      <li key={i} className="px-4 py-3 hover:bg-slate-800/30 transition-colors">
                        <div className="flex items-start gap-3">
                          <span className="shrink-0 flex h-5 w-5 mt-0.5 items-center justify-center rounded-md bg-slate-800 text-[10px] font-black text-slate-400">
                            {i + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <a
                              href={buildGoogleSearchUrl(ex.name)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group inline-flex items-center gap-1 text-sm font-semibold text-white hover:text-lime-400 transition-colors"
                            >
                              {ex.name}
                              <ExternalLink size={11} className="opacity-0 group-hover:opacity-100 transition-opacity text-lime-400" />
                            </a>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {ex.sets} series × {ex.reps} reps
                              {ex.rest_seconds ? ` • ${ex.rest_seconds}s descanso` : ''}
                            </p>
                            {ex.notes && (
                              <p className="text-xs text-slate-600 mt-1 italic">{ex.notes}</p>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Nutrition section */}
            <section>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold tracking-widest text-cyan-400 uppercase">
                  Nutrición
                </p>
                {dayCals > 0 && (
                  <span className="flex items-center gap-1 text-xs font-black text-amber-400">
                    <Flame size={11} /> {dayCals} kcal totales
                  </span>
                )}
              </div>
              {!dietDay ? (
                <div className="rounded-xl bg-slate-800/60 px-4 py-3 text-center">
                  <p className="text-sm text-slate-500">Sin plan nutricional para este día</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {MEAL_CONFIG.map(({ key, tag, tagClass }) => {
                    const meal = dietDay[key];
                    if (!meal) return null;
                    return (
                      <div key={key} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-black tracking-wider uppercase ${tagClass}`}>
                            {tag}
                          </span>
                          <span className="text-xs font-bold text-amber-400">{meal.calories} kcal</span>
                        </div>
                        <p className="text-sm text-white font-medium leading-snug">{meal.name}</p>
                        <div className="flex gap-3 mt-2">
                          <span className="text-xs text-slate-500">
                            P: <span className="text-slate-300 font-semibold">{meal.protein_g}g</span>
                          </span>
                          <span className="text-xs text-slate-500">
                            C: <span className="text-slate-300 font-semibold">{meal.carbs_g}g</span>
                          </span>
                          <span className="text-xs text-slate-500">
                            G: <span className="text-slate-300 font-semibold">{meal.fat_g}g</span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Day card ─────────────────────────────────────────────────────────────────

function DayCard({
  dayKey,
  workout,
  dietDay,
  isToday,
  isTomorrow,
  onClick,
}: {
  dayKey: DayKey;
  workout: WorkoutDay | null | undefined;
  dietDay: DietDay | null | undefined;
  isToday: boolean;
  isTomorrow: boolean;
  onClick: () => void;
}) {
  const isRestDay = !workout || workout.exercises.length === 0;
  const dayCals = getDayCalories(dietDay);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); }}
      className={`
        flex flex-col gap-3 rounded-2xl border p-4 min-w-[168px] max-w-[168px]
        cursor-pointer select-none
        transition-all duration-150 hover:scale-[1.03] active:scale-[0.98]
        ${isToday
          ? 'border-lime-400/40 bg-gradient-to-b from-lime-400/10 to-slate-900 hover:border-lime-400/70 hover:shadow-lime-400/10 hover:shadow-lg'
          : isTomorrow
          ? 'border-cyan-500/30 bg-slate-900 hover:border-cyan-500/60 hover:shadow-cyan-500/5 hover:shadow-md'
          : 'border-slate-800 bg-slate-900 hover:border-slate-600 hover:shadow-slate-900 hover:shadow-md'
        }
      `}
    >
      {/* Day header */}
      <div className="flex items-start justify-between gap-1">
        <div>
          <p className="text-[10px] font-black tracking-widest text-slate-500 uppercase">
            {DAY_SHORT[dayKey]}
          </p>
          <p className={`text-sm font-black mt-0.5 ${isToday ? 'text-lime-400' : 'text-white'}`}>
            {DAY_FULL[dayKey]}
          </p>
        </div>
        {isToday && (
          <span className="shrink-0 rounded-full bg-lime-400 px-2 py-0.5 text-[9px] font-black text-black uppercase tracking-wider">
            HOY
          </span>
        )}
        {isTomorrow && !isToday && (
          <span className="shrink-0 rounded-full bg-cyan-500/20 border border-cyan-500/40 px-2 py-0.5 text-[9px] font-bold text-cyan-400 uppercase tracking-wider">
            MÑN
          </span>
        )}
      </div>

      {/* Workout section */}
      {isRestDay ? (
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-800/60 px-3 py-2.5">
          <Moon size={12} className="text-slate-600 shrink-0" />
          <span className="text-xs font-semibold text-slate-500">Descanso</span>
        </div>
      ) : (
        <div className={`rounded-xl px-3 py-2.5 ${isToday ? 'bg-lime-400/15' : 'bg-slate-800/60'}`}>
          <div className="flex items-center gap-1 mb-1">
            <Dumbbell size={11} className={isToday ? 'text-lime-400' : 'text-slate-400'} />
            <span className={`text-[9px] font-black uppercase tracking-wider ${isToday ? 'text-lime-400' : 'text-slate-500'}`}>
              {workout!.exercises.length} ejerc.
            </span>
          </div>
          <p className="text-xs font-semibold text-white leading-snug line-clamp-2">
            {workout!.name}
          </p>
        </div>
      )}

      {/* Nutrition section */}
      {dietDay ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[9px] font-bold text-slate-500 uppercase tracking-wider">
              <Utensils size={9} />
              Menú
            </span>
            {dayCals > 0 && (
              <span className="flex items-center gap-0.5 text-[9px] font-black text-amber-400">
                <Flame size={9} />
                {dayCals}
              </span>
            )}
          </div>
          {dietDay.breakfast?.name && (
            <p className="text-[11px] text-slate-300 leading-snug line-clamp-1">
              {shortIngredient(dietDay.breakfast.name)}
            </p>
          )}
          {dietDay.lunch?.name && (
            <p className="text-[11px] text-slate-500 leading-snug line-clamp-1">
              {shortIngredient(dietDay.lunch.name)}
            </p>
          )}
          {dietDay.dinner?.name && (
            <p className="text-[11px] text-slate-600 leading-snug line-clamp-1">
              {shortIngredient(dietDay.dinner.name)}
            </p>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-slate-700">Sin menú</p>
      )}

      {/* Click hint */}
      <p className="text-[9px] text-slate-700 text-right mt-auto pt-1">Ver detalles →</p>
    </div>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface WeeklyCalendarProps {
  routineData: Record<string, unknown> | null;
  dietData: Record<string, unknown> | null;
  todayKey: string;
  weekLabel?: string;
  compact?: boolean;
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function WeeklyCalendar({
  routineData,
  dietData,
  todayKey,
  weekLabel,
  compact = false,
}: WeeklyCalendarProps) {
  const [selectedDay, setSelectedDay] = useState<DayKey | null>(null);

  if (!routineData || !dietData) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <Dumbbell size={28} className="mx-auto text-slate-700 mb-3" />
        <p className="text-sm text-slate-500">No hay plan semanal disponible.</p>
      </div>
    );
  }

  const routine = routineData as Record<string, WorkoutDay>;
  const diet = dietData as {
    daily_calories: number;
    days: Record<string, DietDay>;
  };
  const tomorrowKey = getTomorrowKey(todayKey);

  return (
    <>
      <div className="space-y-4">
        {!compact && (
          <div>
            <p className="text-xs font-bold tracking-widest text-lime-400 uppercase mb-1">
              Planificación anticipada
            </p>
            <h2 className="text-xl font-black text-white">Mi Semana</h2>
            {weekLabel ? (
              <p className="text-sm text-slate-400 mt-0.5">{weekLabel}</p>
            ) : (
              <p className="text-sm text-slate-400 mt-0.5">
                Los 7 días de tu plan — toca cualquier día para ver el desglose completo
              </p>
            )}
          </div>
        )}

        {/* Horizontal scroll of day cards */}
        <div className="overflow-x-auto pb-2">
          <div className="flex gap-3">
            {DAYS_ORDERED.map((dayKey) => (
              <DayCard
                key={dayKey}
                dayKey={dayKey}
                workout={routine[dayKey]}
                dietDay={diet.days?.[dayKey]}
                isToday={dayKey === todayKey}
                isTomorrow={dayKey === tomorrowKey}
                onClick={() => setSelectedDay(dayKey)}
              />
            ))}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 px-1">
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="h-2.5 w-2.5 rounded-full bg-lime-400/60" />
            Hoy
          </span>
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="h-2.5 w-2.5 rounded-full border border-cyan-500/40" />
            Mañana
          </span>
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <Dumbbell size={11} className="text-slate-500" />
            Entrenamiento
          </span>
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <Moon size={11} className="text-slate-500" />
            Descanso
          </span>
        </div>
      </div>

      {/* Day detail modal */}
      {selectedDay && (
        <DayDetailModal
          dayKey={selectedDay}
          workout={routine[selectedDay]}
          dietDay={diet.days?.[selectedDay]}
          onClose={() => setSelectedDay(null)}
        />
      )}
    </>
  );
}
