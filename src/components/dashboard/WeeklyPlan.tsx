'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Dumbbell, Moon, Sun, Utensils, Apple, Flame, ExternalLink } from 'lucide-react';
import type { WorkoutDay, DietDay } from '@/types/dashboard';

// ─── Constants ────────────────────────────────────────────────────────────────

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

// ─── Animation variants ───────────────────────────────────────────────────────

const containerVariants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.09, delayChildren: 0.04 },
  },
};

// Cascada "Staggered Fade-In Up" — las tarjetas entran de abajo hacia arriba
const cardVariants = {
  hidden: { opacity: 0, y: 24 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring' as const, stiffness: 320, damping: 26 },
  },
};

// ─── Meal config ──────────────────────────────────────────────────────────────

const MEAL_CONFIG: {
  key: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  label: string;
  tagClass: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  {
    key: 'breakfast',
    label: 'Desayuno',
    tagClass: 'border-amber-500/25 bg-amber-500/10 text-amber-400',
    Icon: Sun,
  },
  {
    key: 'lunch',
    label: 'Comida',
    tagClass: 'border-lime-400/25 bg-lime-400/10 text-lime-400',
    Icon: Utensils,
  },
  {
    key: 'dinner',
    label: 'Cena',
    tagClass: 'border-indigo-400/25 bg-indigo-400/10 text-indigo-400',
    Icon: Moon,
  },
  {
    key: 'snack',
    label: 'Snacks',
    tagClass: 'border-pink-400/25 bg-pink-400/10 text-pink-400',
    Icon: Apple,
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getDayCalories(dietDay: DietDay | null | undefined): number {
  if (!dietDay) return 0;
  return (
    (dietDay.breakfast?.calories ?? 0) +
    (dietDay.lunch?.calories ?? 0) +
    (dietDay.dinner?.calories ?? 0) +
    (dietDay.snack?.calories ?? 0)
  );
}

function buildSearchUrl(name: string): string {
  return `https://www.google.com/search?q=como+hacer+ejercicio+${encodeURIComponent(name)}+ejecucion+video`;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function MealCard({ mealKey, label, tagClass, Icon, meal }: {
  mealKey: string;
  label: string;
  tagClass: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
  meal: DietDay[keyof DietDay] | undefined;
}) {
  return (
    <motion.div
      variants={cardVariants}
      className="rounded-2xl border border-zinc-800 bg-zinc-900/50 backdrop-blur-sm p-4 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-black tracking-widest uppercase ${tagClass}`}>
          <Icon size={10} />
          {label}
        </span>
        {meal && (
          <span className="flex items-center gap-1 text-[11px] font-black text-amber-400">
            <Flame size={11} />
            {meal.calories} kcal
          </span>
        )}
      </div>

      {meal ? (
        <>
          <p className="text-sm font-semibold text-white leading-snug">{meal.name}</p>
          <div className="flex gap-3 mt-auto">
            <span className="text-xs text-zinc-500">
              P: <span className="font-semibold text-zinc-300">{meal.protein_g}g</span>
            </span>
            <span className="text-xs text-zinc-500">
              C: <span className="font-semibold text-zinc-300">{meal.carbs_g}g</span>
            </span>
            <span className="text-xs text-zinc-500">
              G: <span className="font-semibold text-zinc-300">{meal.fat_g}g</span>
            </span>
          </div>
        </>
      ) : (
        <p className="text-sm text-zinc-600">Sin comida programada</p>
      )}
    </motion.div>
  );
}

function WorkoutCard({ workout }: { workout: WorkoutDay | null | undefined }) {
  const isRestDay = !workout || workout.exercises.length === 0;

  return (
    <motion.div
      variants={cardVariants}
      className="sm:col-span-2 rounded-2xl border border-zinc-800 bg-zinc-900/50 backdrop-blur-sm p-4 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-lime-400/25 bg-lime-400/10 px-2.5 py-1 text-[10px] font-black tracking-widest uppercase text-lime-400">
          <Dumbbell size={10} />
          Entrenamiento
        </span>
        {!isRestDay && (
          <span className="text-xs font-bold text-zinc-500">
            {workout!.duration_minutes} min · {workout!.exercises.length} ejerc.
          </span>
        )}
      </div>

      {isRestDay ? (
        <div className="flex items-center gap-2 rounded-xl bg-zinc-800/60 px-4 py-3">
          <Moon size={14} className="text-zinc-500 shrink-0" />
          <span className="text-sm font-semibold text-zinc-400">Día de descanso</span>
        </div>
      ) : (
        <>
          <div>
            <p className="text-sm font-black text-white">{workout!.name}</p>
            <p className="text-xs text-zinc-500 mt-0.5">{workout!.focus}</p>
          </div>
          <ul className="divide-y divide-zinc-800/60 -mx-4 px-4">
            {workout!.exercises.map((ex, i) => (
              <li key={i} className="flex items-start gap-3 py-2.5">
                <span className="shrink-0 flex h-5 w-5 items-center justify-center rounded-md bg-zinc-800 text-[10px] font-black text-zinc-400">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <a
                    href={buildSearchUrl(ex.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-1 text-sm font-semibold text-white hover:text-lime-400 transition-colors"
                  >
                    {ex.name}
                    <ExternalLink size={11} className="opacity-0 group-hover:opacity-100 transition-opacity text-lime-400" />
                  </a>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {ex.sets} series × {ex.reps} reps
                    {ex.rest_seconds ? ` · ${ex.rest_seconds}s descanso` : ''}
                  </p>
                  {ex.notes && (
                    <p className="text-xs text-zinc-600 mt-0.5 italic">{ex.notes}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </motion.div>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface WeeklyPlanProps {
  routineData: Record<string, unknown> | null;
  dietData: Record<string, unknown> | null;
  todayKey: string;
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function WeeklyPlan({ routineData, dietData, todayKey }: WeeklyPlanProps) {
  const initial: DayKey = DAYS_ORDERED.includes(todayKey as DayKey)
    ? (todayKey as DayKey)
    : 'lunes';

  const [selectedDay, setSelectedDay] = useState<DayKey>(initial);

  if (!routineData || !dietData) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center">
        <Dumbbell size={28} className="mx-auto text-zinc-700 mb-3" />
        <p className="text-sm text-zinc-500">No hay plan semanal disponible.</p>
      </div>
    );
  }

  const routine = routineData as Record<string, WorkoutDay>;
  const diet = dietData as { daily_calories: number; days: Record<string, DietDay> };

  const workout = routine[selectedDay];
  const dietDay = diet.days?.[selectedDay];
  const dayCals = getDayCalories(dietDay);
  const isToday = selectedDay === todayKey;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <p className="text-xs font-bold tracking-widest text-lime-400 uppercase mb-1">
          Planificación anticipada
        </p>
        <h2 className="text-xl font-black text-white">Mi Semana</h2>
        <p className="text-sm text-zinc-400 mt-0.5">
          Selecciona un día para ver tu plan completo
        </p>
      </div>

      {/* Day tab selector — carrusel horizontal táctil con snap y sin scrollbar */}
      <div className="-mx-1 overflow-x-auto scrollbar-none snap-x snap-mandatory scroll-smooth px-1">
        <div className="flex gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1 min-w-max">
          {DAYS_ORDERED.map((day) => {
            const isActive = day === selectedDay;
            const isTodayTab = day === todayKey;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`
                  relative flex flex-col items-center gap-0.5 rounded-lg px-3.5 py-2
                  snap-start select-none touch-manipulation transition-all duration-150 min-w-[50px]
                  ${isActive
                    ? 'bg-zinc-800 shadow-sm'
                    : 'hover:bg-zinc-800/50'
                  }
                `}
              >
                <span
                  className={`text-[10px] font-black tracking-widest uppercase transition-colors duration-150
                    ${isActive ? 'text-cyan-400' : 'text-zinc-500 group-hover:text-zinc-300'}
                  `}
                >
                  {DAY_SHORT[day]}
                </span>
                {isTodayTab && (
                  <span
                    className={`h-1 w-1 rounded-full transition-colors duration-150
                      ${isActive ? 'bg-cyan-400' : 'bg-zinc-600'}
                    `}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Day title row */}
      <div className="flex items-center gap-2.5">
        <h3 className="text-base font-black text-white">{DAY_FULL[selectedDay]}</h3>
        {isToday && (
          <span className="rounded-full bg-lime-400 px-2 py-0.5 text-[9px] font-black text-black uppercase tracking-wider">
            HOY
          </span>
        )}
        {dayCals > 0 && (
          <span className="ml-auto flex items-center gap-1 text-xs font-black text-amber-400">
            <Flame size={12} />
            {dayCals} kcal
          </span>
        )}
      </div>

      {/* Animated card grid — key forces re-animation on every tab change */}
      <motion.div
        key={selectedDay}
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        {MEAL_CONFIG.map(({ key, label, tagClass, Icon }) => (
          <MealCard
            key={key}
            mealKey={key}
            label={label}
            tagClass={tagClass}
            Icon={Icon}
            meal={dietDay?.[key]}
          />
        ))}

        <WorkoutCard workout={workout} />
      </motion.div>
    </div>
  );
}
