'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { CalendarDays, LayoutGrid, BarChart2, History, Settings, Apple, Users, Menu } from 'lucide-react';
import { useSettings } from '@/lib/settings';
import StreakRing from './StreakRing';
import LeagueSection from './LeagueSection';
import HydrationWidget from './HydrationWidget';
import WorkoutCard, { type PRAchievement } from './WorkoutCard';
import MuscleHeatMap from './MuscleHeatMap';
import WeeklyContractWidget from './WeeklyContractWidget';
import ShareAchievementCard, { type ShareCardData, type AchievementType } from './ShareAchievementCard';
import { OPEN_SETTINGS_EVENT } from './HeaderAvatar';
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
import MoreSheet from './MoreSheet';
import type {
  DailyLogData,
  WorkoutDay,
  DietDay,
  MealSlot,
  ShoppingListItem,
  WeightLogPoint,
  PlanHistoryItem,
  UserIdentity,
  FitnessProfile,
  ExerciseRecommendation,
  WeeklyContract,
  ContractDay,
  LeagueData,
  RecoveryStatus,
  ProfileFrame,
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

// Frase de respaldo si el endpoint/Groq falla (la UI siempre muestra algo).
const FALLBACK_QUOTE: Record<AchievementType, string> = {
  day_complete: 'HOY GANASTE EL DÍA',
  pr_broken: 'NUEVO LÍMITE ESTABLECIDO',
};

interface QuotePayload {
  achievementType: AchievementType;
  streakDays: number;
  workoutFocus: string;
  prExercise?: string;
}

/** Pide la frase motivacional al endpoint; cae al fallback ante cualquier error. */
async function fetchMotivationalQuote(payload: QuotePayload): Promise<string> {
  try {
    const res = await fetch('/api/motivational-quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = await res.json();
    const quote = typeof data?.quote === 'string' ? data.quote.trim() : '';
    return quote || FALLBACK_QUOTE[payload.achievementType];
  } catch {
    return FALLBACK_QUOTE[payload.achievementType];
  }
}

const MONTHS_ES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

/** Fecha local en formato "29 JUN 2026". */
function formatShareDate(d: Date = new Date()): string {
  return `${d.getDate()} ${MONTHS_ES[d.getMonth()]} ${d.getFullYear()}`;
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
  completedDays: string[];
  recommendations: ExerciseRecommendation[];
  weeklyContract: WeeklyContract | null;
  contractDays: ContractDay[];
  contractJustCompleted: boolean;
  streak: number;
  league: LeagueData;
  /** Estado del reto de recuperación de hoy (día de descanso). */
  recovery: RecoveryStatus;
  /** Marcos de perfil que el usuario ha desbloqueado. */
  unlockedFrames: ProfileFrame[];
  /** Marco actualmente equipado (id) o null. */
  activeFrameId: string | null;
}

export type Tab = 'today' | 'league' | 'week' | 'progress' | 'history' | 'settings';

type TabItem = { id: Tab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> };

// En móvil, Hoy y Liga viven siempre en la barra inferior (uso frecuente).
const PRIMARY_TABS: TabItem[] = [
  { id: 'today',  label: 'Hoy',  Icon: CalendarDays },
  { id: 'league', label: 'Liga', Icon: Users        },
];

// En móvil, estas cuatro se agrupan detrás del botón central "Más".
const MORE_TABS: TabItem[] = [
  { id: 'week',    label: 'Mi Semana', Icon: LayoutGrid },
  { id: 'progress',label: 'Progreso',  Icon: BarChart2  },
  { id: 'history', label: 'Historial', Icon: History    },
  { id: 'settings',label: 'Ajustes',   Icon: Settings   },
];

// La barra de escritorio no tiene problema de espacio: muestra las 6 secciones.
const TABS: TabItem[] = [...PRIMARY_TABS, ...MORE_TABS];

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
  completedDays,
  recommendations,
  weeklyContract,
  contractDays,
  contractJustCompleted,
  streak,
  league,
  recovery,
  unlockedFrames,
  activeFrameId,
}: DashboardTabsProps) {
  const [activeTab, setActiveTab] = useState<Tab>('today');
  const [moreOpen, setMoreOpen] = useState(false);
  const { hydrationTarget } = useSettings();

  // Una de las secciones "Más" está activa → refleja el estado en el botón central.
  const moreActive = MORE_TABS.some((t) => t.id === activeTab);

  // Solicitudes de amistad entrantes sin responder → puntito rojo en la tab Liga.
  // Persiste solo, porque `league.pendingRequests` viene revalidado del servidor:
  // el indicador desaparece únicamente cuando aceptas/rechazas la solicitud.
  const hasPendingRequests = league.pendingRequests.length > 0;

  // El avatar del header (RSC) abre Ajustes vía evento global, sin prop drilling.
  useEffect(() => {
    const open = () => {
      setActiveTab('settings');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);

  // Lifted state for reactive progress tracking across child components
  const [liveWater, setLiveWater] = useState(dailyLog.water_liters);
  const [liveMeals, setLiveMeals] = useState(dailyLog.meals_completed);
  const [liveCompletedMeals, setLiveCompletedMeals] = useState<MealSlot[]>(dailyLog.completed_meals ?? []);
  const [liveWorkout, setLiveWorkout] = useState(dailyLog.workout_completed);
  const [liveExercisesDone, setLiveExercisesDone] = useState(
    dailyLog.completed_exercises.filter(Boolean).length,
  );

  const isRestDay = !todayWorkout || todayWorkout.exercises.length === 0;

  const liveDailyLog: DailyLogData = {
    ...dailyLog,
    water_liters: liveWater,
    meals_completed: liveMeals,
    workout_completed: liveWorkout,
  };

  const liveProgress = calcLiveProgress(liveWater, liveMeals, liveWorkout, isRestDay, hydrationTarget);

  // ── Share Achievement overlay ───────────────────────────────────────────
  const [shareCard, setShareCard] = useState<ShareCardData | null>(null);

  function baseStats() {
    return {
      workoutFocus: todayWorkout?.focus ?? 'Descanso',
      exercisesCompleted: isRestDay ? 0 : liveExercisesDone,
      exercisesTotal: todayWorkout?.exercises.length ?? 0,
      waterLiters: liveWater,
      mealsCompleted: liveMeals,
      mealsTotal: 4,
      streakDays: streak,
    };
  }

  // PR roto → abre el overlay de compartir directamente.
  async function handlePR(pr: PRAchievement) {
    const quote = await fetchMotivationalQuote({
      achievementType: 'pr_broken',
      streakDays: streak,
      workoutFocus: todayWorkout?.focus ?? '',
      prExercise: pr.exerciseName,
    });
    setShareCard({
      achievementType: 'pr_broken',
      quote,
      date: formatShareDate(),
      stats: { ...baseStats(), prExercise: pr.exerciseName, prWeightKg: pr.weightKg, prReps: pr.reps },
    });
  }

  // Día completo → el usuario abre el share card desde el botón de la
  // celebración (CelebrationOverlay), que ya muestra el confeti y la racha real.
  async function openDayCompleteShare() {
    const focus = todayWorkout?.focus ?? 'Descanso';
    const quote = await fetchMotivationalQuote({
      achievementType: 'day_complete',
      streakDays: streak,
      workoutFocus: focus,
    });
    setShareCard({
      achievementType: 'day_complete',
      quote,
      date: formatShareDate(),
      stats: baseStats(),
    });
  }

  // Botón de tab de la barra inferior móvil (reutilizado por PRIMARY_TABS).
  function renderTabButton({ id, label, Icon }: TabItem) {
    const active = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setActiveTab(id)}
        aria-current={active ? 'page' : undefined}
        className="relative flex flex-col items-center justify-center gap-1
          rounded-2xl px-3 py-2 select-none touch-manipulation"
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
          <span className="relative">
            <Icon
              size={21}
              aria-hidden="true"
              className={`transition-colors duration-200 ${active ? 'text-lime-400' : 'text-slate-500'}`}
            />
            {id === 'league' && hasPendingRequests && (
              <span
                role="status"
                aria-label="Tienes solicitudes de amistad pendientes"
                className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-zinc-950"
              />
            )}
          </span>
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
  }

  return (
    <div className="space-y-5">
      <CelebrationOverlay progress={liveProgress} streak={streak} onShare={openDayCompleteShare} />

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
                relative flex flex-1 items-center justify-center gap-1.5 rounded-lg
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
              {id === 'league' && hasPendingRequests && (
                <span
                  role="status"
                  aria-label="Tienes solicitudes de amistad pendientes"
                  className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-slate-900"
                />
              )}
            </button>
          ))}
          {/* Aperitivos vive en su propia ruta (/dashboard/aperitivos) */}
          <Link
            href="/dashboard/aperitivos"
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5
              text-sm font-semibold whitespace-nowrap transition-all duration-150 min-w-[72px]
              text-lime-400 hover:bg-slate-800"
          >
            <Apple size={14} aria-hidden="true" />
            Aperitivos
          </Link>
        </div>
      </div>

      {/* ── Tab: Hoy ─────────────────────────────────────────────────────── */}
      {activeTab === 'today' && (
        <div className="space-y-5">
        {/* Ánimo recibido de la Liga: indicador pequeño también fuera de la tab Liga */}
        {league.reactionsToday.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('league')}
            className="flex w-full items-center gap-2 rounded-xl border border-lime-400/25 bg-lime-400/10 px-4 py-2.5 text-left transition-colors hover:bg-lime-400/15"
          >
            <span aria-hidden="true">
              {[...new Set(league.reactionsToday.map((r) => r.emoji))].join(' ')}
            </span>
            <span className="text-xs font-semibold text-lime-300">
              {new Set(league.reactionsToday.map((r) => r.fromName)).size === 1
                ? `${league.reactionsToday[0].fromName} te mandó ánimo hoy`
                : `${new Set(league.reactionsToday.map((r) => r.fromName)).size} amigos te mandaron ánimo hoy`}
            </span>
          </button>
        )}
        <WeeklyContractWidget
          contract={weeklyContract}
          days={contractDays}
          justCompleted={contractJustCompleted}
        />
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
              onWorkoutComplete={(v, count) => {
                setLiveWorkout(v);
                if (typeof count === 'number') setLiveExercisesDone(count);
              }}
              onPR={handlePR}
              recommendations={recommendations}
              recovery={recovery}
            />
            {todayWorkout !== null && !isRestDay && (
              <MuscleHeatMap
                todayFocus={todayWorkout.focus}
                weekRoutineData={routineData}
                completedDays={completedDays}
              />
            )}
            <NutritionCard
              todayDiet={todayDiet}
              dailyCalories={dailyCalories}
              macros={macros}
              completedMeals={liveCompletedMeals}
              dietId={dietId}
              onMealsChange={(mealKeys: MealSlot[]) => {
                setLiveCompletedMeals(mealKeys);
                setLiveMeals(mealKeys.length);
              }}
            />
          </div>
        </div>
        </div>
      )}

      {/* ── Tab: Liga ────────────────────────────────────────────────────── */}
      {activeTab === 'league' && (
        <LeagueSection league={league} myDisplayId={userIdentity.displayId} />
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
        <SettingsView
          userIdentity={userIdentity}
          fitnessProfile={fitnessProfile}
          unlockedFrames={unlockedFrames}
          activeFrameId={activeFrameId}
        />
      )}

      {/* ── Bottom Tab Bar móvil — glassmorphism premium + cápsula flotante ── */}
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-zinc-800/60 bg-zinc-950/80
          backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="relative mx-auto flex max-w-md items-stretch justify-between px-4 pt-1.5">
          {/* Grupo izquierdo: Hoy + Liga — flex-1 para no quedar pegados al borde */}
          <div className="flex flex-1 items-stretch justify-start gap-8">
            {PRIMARY_TABS.slice(0, 1).map(renderTabButton) /* Hoy */}
            {PRIMARY_TABS.slice(1).map(renderTabButton) /* Liga */}
          </div>

          {/* Botón central "Más" — centrado absoluto respecto a TODA la barra, ya no es flex-1 */}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="Más opciones"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className="absolute left-1/2 top-0 flex -translate-x-1/2 flex-col items-center justify-center"
          >
            <span
              className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full
                bg-gradient-to-br from-lime-400 to-cyan-500 shadow-lg shadow-lime-400/30
                ring-4 ring-zinc-950 transition-transform active:scale-95"
            >
              <Menu size={22} className="text-black" aria-hidden="true" />
            </span>
            <span
              className={`mt-1 text-[10px] font-bold tracking-wide transition-colors duration-200 ${
                moreActive ? 'text-lime-400' : 'text-slate-500'
              }`}
            >
              Más
            </span>
          </button>

          {/* Grupo derecho: Aperitivos — flex-1 y alineado al borde derecho */}
          <div className="flex flex-1 items-stretch justify-end">
            <Link
              href="/dashboard/aperitivos"
              className="relative flex flex-col items-center justify-center gap-1 rounded-2xl px-4 py-2
                select-none touch-manipulation"
            >
              <span className="relative z-10 flex flex-col items-center gap-1">
                <Apple size={21} aria-hidden="true" className="text-lime-400" />
                <span className="text-[10px] font-bold tracking-wide text-lime-400">Aperitivos</span>
              </span>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hoja inferior con las secciones secundarias (solo móvil) */}
      <MoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        tabs={MORE_TABS}
        activeTab={activeTab}
        onSelect={setActiveTab}
      />

      {/* Overlay de logro: día completo o PR roto */}
      {shareCard && (
        <ShareAchievementCard
          achievementType={shareCard.achievementType}
          quote={shareCard.quote}
          stats={shareCard.stats}
          date={shareCard.date}
          onClose={() => setShareCard(null)}
        />
      )}
    </div>
  );
}
