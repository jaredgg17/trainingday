'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, LayoutGrid, BarChart2, History, Settings } from 'lucide-react';
import { useSettings } from '@/lib/settings';
import StreakRing from './StreakRing';
import HydrationWidget from './HydrationWidget';
import WorkoutCard from './WorkoutCard';
import NutritionCard from './NutritionCard';
import WeightChart from './WeightChart';
import ShoppingList from './ShoppingList';
import ProgressChatbox from './ProgressChatbox';
import PlanHistory from './PlanHistory';
import WeeklyCalendar from './WeeklyCalendar';
import WeeklyPlan from './WeeklyPlan';
import GroceryList from './GroceryList';
import CelebrationOverlay from './CelebrationOverlay';
import SettingsView from './SettingsView';
import type {
  DailyLogData,
  WorkoutDay,
  DietDay,
  ShoppingListItem,
  WeightLogPoint,
  PlanHistoryItem,
  UserIdentity,
  FitnessProfile,
} from '@/types/dashboard';

function calcLiveProgress(
  waterLiters: number,
  mealsCompleted: number,
  workoutCompleted: boolean,
  isRestDay: boolean,
  waterTarget: number,
): number {
  const workout = isRestDay ? 1 : workoutCompleted ? 1 : 0;
  const meals = mealsCompleted / 4;
  const water = Math.min(waterLiters, waterTarget) / waterTarget;
  return (workout + meals + water) / 3;
}

interface DashboardTabsProps {
  dailyLog: DailyLogData;
  todayWorkout: WorkoutDay | null;
  todayDiet: DietDay | null;
  dailyCalories: number;
  macros: { protein_g: number; carbs_g: number; fat_g: number } | null;
  todayLabel: string;
  todayKey: string;
  weightLogs: WeightLogPoint[];
  shoppingList: ShoppingListItem[];
  dietId: string | null;
  routineData: Record<string, unknown> | null;
  dietData: Record<string, unknown> | null;
  justificacionProgreso: string | null;
  planHistory: PlanHistoryItem[];
  userIdentity: UserIdentity;
  fitnessProfile: FitnessProfile | null;
}

type Tab = 'today' | 'week' | 'progress' | 'history' | 'settings';

const TABS: { id: Tab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { id: 'today',   label: 'Hoy',       Icon: CalendarDays },
  { id: 'week',    label: 'Mi Semana', Icon: LayoutGrid   },
  { id: 'progress',label: 'Progreso',  Icon: BarChart2    },
  { id: 'history', label: 'Historial', Icon: History      },
  { id: 'settings',label: 'Ajustes',   Icon: Settings     },
];

export default function DashboardTabs({
  dailyLog,
  todayWorkout,
  todayDiet,
  dailyCalories,
  macros,
  todayLabel,
  todayKey,
  weightLogs,
  shoppingList,
  dietId,
  routineData,
  dietData,
  justificacionProgreso,
  planHistory,
  userIdentity,
  fitnessProfile,
}: DashboardTabsProps) {
  const [activeTab, setActiveTab] = useState<Tab>('today');
  const { hydrationTarget } = useSettings();

  // Lifted state for reactive progress tracking across child components
  const [liveWater, setLiveWater] = useState(dailyLog.water_liters);
  const [liveMeals, setLiveMeals] = useState(dailyLog.meals_completed);
  const [liveWorkout, setLiveWorkout] = useState(dailyLog.workout_completed);

  const isRestDay = !todayWorkout || todayWorkout.exercises.length === 0;

  const liveDailyLog: DailyLogData = {
    ...dailyLog,
    water_liters: liveWater,
    meals_completed: liveMeals,
    workout_completed: liveWorkout,
  };

  const liveProgress = calcLiveProgress(liveWater, liveMeals, liveWorkout, isRestDay, hydrationTarget);

  return (
    <div className="space-y-5">
      <CelebrationOverlay progress={liveProgress} />

      {/* Tab bar de escritorio — oculto en móvil (sustituido por la bottom bar) */}
      <div className="hidden md:block overflow-x-auto">
        <div role="tablist" aria-label="Secciones del panel" className="flex gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1 min-w-max w-full">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`
                flex flex-1 items-center justify-center gap-1.5 rounded-lg
                px-3 py-2.5 text-sm font-semibold whitespace-nowrap
                transition-all duration-150 min-w-[72px]
                ${activeTab === id
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-300'
                }
              `}
            >
              <Icon size={14} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab: Hoy ─────────────────────────────────────────────────────── */}
      {activeTab === 'today' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 flex flex-col gap-5">
            <StreakRing dailyLog={liveDailyLog} isRestDay={isRestDay} />
            <HydrationWidget
              initial={dailyLog.water_liters}
              onWaterChange={(v) => setLiveWater(v)}
            />
          </div>
          <div className="lg:col-span-8 flex flex-col gap-5">
            <WorkoutCard
              workout={todayWorkout}
              isCompleted={dailyLog.workout_completed}
              completedExercises={dailyLog.completed_exercises}
              todayLabel={todayLabel}
              onWorkoutComplete={(v) => setLiveWorkout(v)}
            />
            <NutritionCard
              todayDiet={todayDiet}
              dailyCalories={dailyCalories}
              macros={macros}
              mealsCompleted={dailyLog.meals_completed}
              dietId={dietId}
              onMealsChange={(v) => setLiveMeals(v)}
            />
          </div>
        </div>
      )}

      {/* ── Tab: Mi Semana ───────────────────────────────────────────────── */}
      {activeTab === 'week' && (
        <div className="space-y-6">
          <WeeklyPlan
            routineData={routineData}
            dietData={dietData}
            todayKey={todayKey}
          />
          <GroceryList shoppingList={shoppingList} />
        </div>
      )}

      {/* ── Tab: Progreso ────────────────────────────────────────────────── */}
      {activeTab === 'progress' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <WeightChart weightLogs={weightLogs} />
            <ShoppingList items={shoppingList} dietId={dietId} />
          </div>
          <ProgressChatbox />
        </div>
      )}

      {/* ── Tab: Historial ───────────────────────────────────────────────── */}
      {activeTab === 'history' && (
        <PlanHistory
          planHistory={planHistory}
          justificacionProgreso={justificacionProgreso}
          currentRoutineData={routineData}
          currentDietData={dietData}
          currentShoppingList={shoppingList}
          todayKey={todayKey}
        />
      )}

      {/* ── Tab: Ajustes ─────────────────────────────────────────────────── */}
      {activeTab === 'settings' && (
        <SettingsView userIdentity={userIdentity} fitnessProfile={fitnessProfile} />
      )}

      {/* ── Bottom Tab Bar móvil — glassmorphism premium + cápsula flotante ── */}
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-zinc-800/60 bg-zinc-950/80
          backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="mx-auto flex max-w-md items-stretch justify-around px-2 pt-1.5">
          {TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-1 flex-col items-center justify-center gap-1
                  rounded-2xl py-2 select-none touch-manipulation"
              >
                {/* Cápsula deslizante de fondo (verde neón) */}
                {active && (
                  <motion.span
                    layoutId="activeMobileTab"
                    className="absolute inset-x-2 inset-y-0.5 rounded-2xl border border-lime-400/25 bg-lime-400/10"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  />
                )}
                <span className="relative z-10 flex flex-col items-center gap-1">
                  <Icon
                    size={21}
                    aria-hidden="true"
                    className={`transition-colors duration-200 ${active ? 'text-lime-400' : 'text-slate-500'}`}
                  />
                  <span
                    className={`text-[10px] font-bold tracking-wide transition-colors duration-200 ${
                      active ? 'text-lime-400' : 'text-slate-500'
                    }`}
                  >
                    {label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
