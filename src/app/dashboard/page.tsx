import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import pool from '@/lib/db';
import BrandLogo from '@/components/ui/BrandLogo';
import DashboardTabs from '@/components/dashboard/DashboardTabs';
import DashboardEmpty from '@/components/dashboard/DashboardEmpty';
import RecalculateModal from '@/components/dashboard/RecalculateModal';
import FooterDisclaimer from '@/components/dashboard/FooterDisclaimer';
import StreakFlame from '@/components/dashboard/StreakFlame';
import type { WorkoutDay, DietDay, DailyLogData, ShoppingListItem, WeightLogPoint, PlanHistoryItem, UserIdentity, FitnessProfile, MainGoal } from '@/types/dashboard';

const DAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const DAY_LABELS_ES: Record<string, string> = {
  lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles',
  jueves: 'Jueves', viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo',
};

// Fecha local YYYY-MM-DD (la BD guarda log_date con CURRENT_DATE del servidor)
function localYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface StreakRow {
  log_date: Date | string;
  workout_completed: boolean;
  meals_completed: number;
  water_glasses: number;
}

// Racha = días activos consecutivos (entreno, comidas o agua) terminando hoy.
// Si hoy aún no hay actividad registrada, no se rompe: se cuenta desde ayer.
function computeStreak(rows: StreakRow[]): number {
  const active = new Set<string>();
  for (const r of rows) {
    const key = r.log_date instanceof Date ? localYmd(r.log_date) : String(r.log_date).slice(0, 10);
    if (r.workout_completed || (r.meals_completed ?? 0) > 0 || (r.water_glasses ?? 0) > 0) {
      active.add(key);
    }
  }

  const cursor = new Date();
  if (!active.has(localYmd(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (active.has(localYmd(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

async function getDashboardData(userId: string) {
  const todayKey = DAYS_ES[new Date().getDay()];

  const [routineResult, dietResult, weightResult, historyResult, streakResult, identityResult, profileResult] = await Promise.all([
    pool.query(
      `SELECT routine_data, justificacion_progreso FROM routines
       WHERE user_id = $1 AND is_active = true
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    ),
    pool.query(
      `SELECT id, diet_data, shopping_list FROM diets
       WHERE user_id = $1 AND is_active = true
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    ),
    pool.query(
      `SELECT recorded_date, weight_kg FROM weight_logs
       WHERE user_id = $1
       ORDER BY recorded_date ASC LIMIT 20`,
      [userId]
    ),
    pool.query(
      `SELECT id, week_start_date, week_end_date, is_active, justificacion_progreso
       FROM routines
       WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 10`,
      [userId]
    ),
    pool.query(
      `SELECT log_date, workout_completed, meals_completed, water_glasses
       FROM daily_logs
       WHERE user_id = $1
       ORDER BY log_date DESC LIMIT 90`,
      [userId]
    ),
    pool.query(
      `SELECT name, email, image FROM users WHERE id = $1`,
      [userId]
    ),
    pool.query(
      `SELECT weight_kg, height_cm, main_goal FROM user_profiles WHERE user_id = $1`,
      [userId]
    ),
  ]);

  const streak = computeStreak(streakResult.rows as StreakRow[]);

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date)
     VALUES ($1, CURRENT_DATE)
     ON CONFLICT (user_id, log_date) DO NOTHING`,
    [userId]
  );
  const logResult = await pool.query(
    `SELECT workout_completed, meals_completed, water_glasses,
            completed_exercises, missing_exercises_reason
     FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
    [userId]
  );

  const hasPlan = routineResult.rows.length > 0 && dietResult.rows.length > 0;

  let todayWorkout: WorkoutDay | null = null;
  let todayDiet: DietDay | null = null;
  let dailyCalories = 0;
  let macros: { protein_g: number; carbs_g: number; fat_g: number } | null = null;
  let dietId: string | null = null;
  let shoppingList: ShoppingListItem[] = [];
  let fullRoutineData: Record<string, unknown> | null = null;
  let fullDietData: Record<string, unknown> | null = null;
  let justificacionProgreso: string | null = null;

  if (hasPlan) {
    const routineRow = routineResult.rows[0];
    const routineData = routineRow.routine_data as Record<string, WorkoutDay>;
    todayWorkout = routineData[todayKey] ?? null;
    fullRoutineData = routineRow.routine_data as Record<string, unknown>;
    justificacionProgreso = (routineRow.justificacion_progreso as string | null) ?? null;

    const dietRow = dietResult.rows[0];
    dietId = dietRow.id as string;

    const dietData = dietRow.diet_data as {
      daily_calories: number;
      macros: { protein_g: number; carbs_g: number; fat_g: number };
      days: Record<string, DietDay>;
    };
    dailyCalories = dietData.daily_calories ?? 0;
    macros = dietData.macros ?? null;
    todayDiet = dietData.days?.[todayKey] ?? null;
    fullDietData = dietRow.diet_data as Record<string, unknown>;

    shoppingList = (dietRow.shopping_list as ShoppingListItem[]) ?? [];
  }

  const weightLogs: WeightLogPoint[] = weightResult.rows.map((row) => ({
    date: new Date(row.recorded_date).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
    }),
    weight: parseFloat(row.weight_kg),
  }));

  const rawLog = logResult.rows[0] ?? {
    workout_completed: false,
    meals_completed: 0,
    water_glasses: 0,
    completed_exercises: [],
    missing_exercises_reason: null,
  };
  const dailyLog: DailyLogData = {
    workout_completed: rawLog.workout_completed,
    meals_completed: rawLog.meals_completed,
    // water_glasses stores 0.25L units as integers; convert back to liters
    water_liters: (rawLog.water_glasses ?? 0) / 4,
    completed_exercises: Array.isArray(rawLog.completed_exercises) ? rawLog.completed_exercises as boolean[] : [],
    missing_exercises_reason: (rawLog.missing_exercises_reason as string | null) ?? null,
  };

  const planHistory: PlanHistoryItem[] = historyResult.rows.map((row) => ({
    id: row.id as string,
    weekStartDate: row.week_start_date instanceof Date
      ? row.week_start_date.toISOString().split('T')[0]
      : String(row.week_start_date),
    weekEndDate: row.week_end_date
      ? (row.week_end_date instanceof Date
          ? row.week_end_date.toISOString().split('T')[0]
          : String(row.week_end_date))
      : null,
    isActive: row.is_active as boolean,
    justificacionProgreso: (row.justificacion_progreso as string | null) ?? null,
  }));

  const identityRow = identityResult.rows[0] ?? {};
  const userIdentity: UserIdentity = {
    name: (identityRow.name as string | null) ?? null,
    email: (identityRow.email as string | null) ?? null,
    image: (identityRow.image as string | null) ?? null,
  };

  const profileRow = profileResult.rows[0];
  const fitnessProfile: FitnessProfile | null = profileRow
    ? {
        weightKg: parseFloat(profileRow.weight_kg),
        heightCm: parseFloat(profileRow.height_cm),
        mainGoal: (profileRow.main_goal as MainGoal) ?? 'maintain',
      }
    : null;

  return {
    todayKey,
    todayWorkout,
    todayDiet,
    dailyCalories,
    macros,
    dailyLog,
    hasPlan,
    dietId,
    shoppingList,
    weightLogs,
    fullRoutineData,
    fullDietData,
    justificacionProgreso,
    planHistory,
    streak,
    userIdentity,
    fitnessProfile,
  };
}

function formatGreeting(email: string | null | undefined): string {
  if (!email) return 'Hola';
  const name = email.split('@')[0];
  return `Hola, ${name.charAt(0).toUpperCase() + name.slice(1)}`;
}

function formatDate(): string {
  return new Date().toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/onboarding');

  const {
    todayKey,
    todayWorkout,
    todayDiet,
    dailyCalories,
    macros,
    dailyLog,
    hasPlan,
    dietId,
    shoppingList,
    weightLogs,
    fullRoutineData,
    fullDietData,
    justificacionProgreso,
    planHistory,
    streak,
    userIdentity,
    fitnessProfile,
  } = await getDashboardData(session.user.id);

  const todayLabel = DAY_LABELS_ES[todayKey] ?? todayKey;

  return (
    <div className="min-h-[100dvh] bg-slate-950">
      {/* Header compacto y fijo — logo + marca + Streak Flame, con safe-area */}
      <header className="sticky top-0 z-30 border-b border-slate-800/60 bg-slate-950/90 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
          <BrandLogo
            logoSize={26}
            showTextOnMobile
            textClass="font-bold tracking-wide text-base sm:text-xl text-lime-400"
          />
          <div className="flex items-center gap-4">
            <p className="hidden text-xs text-slate-500 capitalize sm:block">{formatDate()}</p>
            <StreakFlame days={streak} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-black text-white sm:text-3xl">
            {formatGreeting(session.user.email)}
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            {hasPlan
              ? `Tu plan de ${todayLabel} está listo.`
              : 'Completa el onboarding para ver tu plan personalizado.'}
          </p>
        </div>

        {!hasPlan ? (
          <DashboardEmpty />
        ) : (
          <DashboardTabs
            dailyLog={dailyLog}
            todayWorkout={todayWorkout}
            todayDiet={todayDiet}
            dailyCalories={dailyCalories}
            macros={macros}
            todayLabel={todayLabel}
            todayKey={todayKey}
            weightLogs={weightLogs}
            shoppingList={shoppingList}
            dietId={dietId}
            routineData={fullRoutineData}
            dietData={fullDietData}
            justificacionProgreso={justificacionProgreso}
            planHistory={planHistory}
            userIdentity={{ ...userIdentity, email: userIdentity.email ?? session.user.email ?? null }}
            fitnessProfile={fitnessProfile}
          />
        )}
      </main>

      {hasPlan && <RecalculateModal />}
      <FooterDisclaimer />
    </div>
  );
}
