import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import pool from '@/lib/db';
import BrandLogo from '@/components/ui/BrandLogo';
import DashboardTabs from '@/components/dashboard/DashboardTabs';
import DashboardEmpty from '@/components/dashboard/DashboardEmpty';
import RecalculateModal from '@/components/dashboard/RecalculateModal';
import FooterDisclaimer from '@/components/dashboard/FooterDisclaimer';
import StreakFlame from '@/components/dashboard/StreakFlame';
import VerifyEmailBanner from '@/components/dashboard/VerifyEmailBanner';
import HeaderAvatar from '@/components/dashboard/HeaderAvatar';
import ProfileNudge from '@/components/dashboard/ProfileNudge';
import { computeStreak, type StreakRow } from '@/lib/dates';
import { fullName, effectiveAvatar, avatarInitials } from '@/lib/user-display';
import { getWeightRecommendations, evaluateWeeklyContract, getOrCreateWeeklyContract } from '@/app/dashboard/actions';
import { getFriendsData, getPendingRequests, getReactionsReceivedToday, getStreakFreezeState, awardXpForToday, XP_RULES } from '@/lib/league';
import { getRecoveryStatus, getUnlockedFrames, getActiveFrame } from '@/lib/recovery';
import { dayPlannedTotals } from '@/lib/food';
import type { WorkoutDay, DietDay, DailyLogData, MealSlot, ShoppingListItem, WeightLogPoint, PlanHistoryItem, UserIdentity, FitnessProfile, MainGoal, ExerciseRecommendation, LeagueData } from '@/types/dashboard';

const DAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const DAY_LABELS_ES: Record<string, string> = {
  lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles',
  jueves: 'Jueves', viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo',
};

async function getDashboardData(userId: string) {
  const todayKey = DAYS_ES[new Date().getDay()];

  const [routineResult, dietResult, weightResult, historyResult, streakResult, identityResult, profileResult, freezeResult, friends, pendingRequests, reactionsToday, freezeState, recovery, unlockedFrames, activeFrame] = await Promise.all([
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
      `SELECT name, email, image, email_verified, first_name, last_name, display_id, avatar_url,
              (password_hash IS NOT NULL) AS has_password
       FROM users WHERE id = $1`,
      [userId]
    ),
    pool.query(
      `SELECT weight_kg, height_cm, main_goal FROM user_profiles WHERE user_id = $1`,
      [userId]
    ),
    pool.query(
      `SELECT freeze_date FROM streak_freeze_applications
       WHERE user_id = $1 AND freeze_date >= CURRENT_DATE - INTERVAL '90 days'`,
      [userId]
    ),
    // Liga social (Fase 4A)
    getFriendsData(userId),
    getPendingRequests(userId),
    getReactionsReceivedToday(userId),
    getStreakFreezeState(userId),
    // Reto de Descanso (recuperación activa + cofre + marcos)
    getRecoveryStatus(userId),
    getUnlockedFrames(userId),
    getActiveFrame(userId),
  ]);

  // Los días con amuleto aplicado cuentan como activos para la racha.
  const streak = computeStreak(
    streakResult.rows as StreakRow[],
    new Date(),
    freezeResult.rows.map((r) => r.freeze_date as Date | string)
  );

  // Bono de racha (Fase 4B): evaluación lazy al cargar el dashboard, sin cron.
  // Si hoy la racha está activa, +5 XP una sola vez (ON CONFLICT DO NOTHING),
  // así recargar la página muchas veces no duplica los puntos.
  if (streak >= 1) {
    await awardXpForToday(pool, userId, 'streak_bonus', XP_RULES.streak_bonus);
  }

  const league: LeagueData = {
    friends,
    pendingRequests,
    reactionsToday,
    ...freezeState,
  };

  // Días de la semana actual (lunes→domingo) con el entrenamiento completado.
  const weekCompletedDays: string[] = (() => {
    const now = new Date();
    const dow = now.getDay(); // 0 dom … 6 sáb
    const monday = new Date(now);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(now.getDate() + (dow === 0 ? -6 : 1 - dow));
    const days: string[] = [];
    for (const row of streakResult.rows as { log_date: string | Date; workout_completed: boolean }[]) {
      if (!row.workout_completed) continue;
      const d = new Date(row.log_date);
      d.setHours(0, 0, 0, 0);
      if (d >= monday) days.push(DAYS_ES[d.getDay()]);
    }
    return days;
  })();

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date)
     VALUES ($1, CURRENT_DATE)
     ON CONFLICT (user_id, log_date) DO NOTHING`,
    [userId]
  );
  const logResult = await pool.query(
    `SELECT workout_completed, meals_completed, completed_meals, water_glasses,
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
    todayDiet = dietData.days?.[todayKey] ?? null;
    // El objetivo de HOY es la suma real de las 4 comidas planeadas de hoy,
    // no el promedio semanal (`dietData.daily_calories`/`macros`). Así, al
    // marcar las 4 comidas, consumido y objetivo coinciden exactamente.
    const todayTargetTotals = dayPlannedTotals(todayDiet);
    dailyCalories = todayTargetTotals.calories;
    macros = { protein_g: todayTargetTotals.protein_g, carbs_g: todayTargetTotals.carbs_g, fat_g: todayTargetTotals.fat_g };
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
    completed_meals: [],
    water_glasses: 0,
    completed_exercises: [],
    missing_exercises_reason: null,
  };
  const dailyLog: DailyLogData = {
    workout_completed: rawLog.workout_completed,
    meals_completed: rawLog.meals_completed,
    completed_meals: Array.isArray(rawLog.completed_meals) ? (rawLog.completed_meals as MealSlot[]) : [],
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
    hasPassword: Boolean(identityRow.has_password),
    firstName: (identityRow.first_name as string | null) ?? null,
    lastName: (identityRow.last_name as string | null) ?? null,
    displayId: identityRow.display_id != null ? Number(identityRow.display_id) : null,
    avatarUrl: (identityRow.avatar_url as string | null) ?? null,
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
    weekCompletedDays,
    emailVerified: Boolean(identityRow.email_verified),
    league,
    recovery,
    unlockedFrames,
    activeFrame,
  };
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

  // El JWT puede seguir siendo válido apuntando a un usuario que ya no existe
  // (cuenta borrada / BD reseteada). Sin esta guarda, el INSERT en daily_logs
  // viola la FK y el dashboard entra en bucle de 500. Limpiamos la sesión.
  const userExists = await pool.query('SELECT 1 FROM users WHERE id = $1', [session.user.id]);
  if (userExists.rows.length === 0) redirect('/api/auth/clear-session');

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
    weekCompletedDays,
    emailVerified,
    league,
    recovery,
    unlockedFrames,
    activeFrame,
  } = await getDashboardData(session.user.id);

  const todayLabel = DAY_LABELS_ES[todayKey] ?? todayKey;

  // Identidad para el header y el saludo (nombre real > nombre de Google > email).
  const headerAvatar = effectiveAvatar(userIdentity);
  const headerInitials = avatarInitials(userIdentity);
  const headerName = fullName(userIdentity) ?? userIdentity.name ?? userIdentity.email ?? 'Atleta';
  const greetName =
    userIdentity.firstName?.trim() || userIdentity.name?.trim()?.split(' ')[0] || null;
  // Nudge solo si NO hay nombre alguno (los usuarios de Google ya traen uno).
  const needsName = !greetName;

  // Fase 2 — recomendaciones de carga y contrato semanal (solo si hay plan).
  const isRestDay = !todayWorkout || todayWorkout.exercises.length === 0;
  const recommendationsP: Promise<ExerciseRecommendation[]> =
    hasPlan && todayWorkout && !isRestDay
      ? getWeightRecommendations(todayWorkout.exercises)
      : Promise.resolve([]);

  const { justCompleted: contractJustCompleted } = hasPlan
    ? await evaluateWeeklyContract()
    : { justCompleted: false };
  const contractView = hasPlan
    ? await getOrCreateWeeklyContract()
    : { contract: null, days: [] };
  const recommendations = await recommendationsP;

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
            <HeaderAvatar avatar={headerAvatar} initials={headerInitials} name={headerName} frameGradient={activeFrame?.gradientClasses ?? null} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-black text-white sm:text-3xl">
            {greetName ? `Hola, ${greetName}` : 'Tu perfil'}
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            {hasPlan
              ? `Tu plan de ${todayLabel} está listo.`
              : 'Completa el onboarding para ver tu plan personalizado.'}
          </p>
          {needsName && <ProfileNudge />}
        </div>

        {!emailVerified && (
          <div className="mb-6">
            <VerifyEmailBanner />
          </div>
        )}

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
            completedDays={weekCompletedDays}
            recommendations={recommendations}
            weeklyContract={contractView.contract}
            contractDays={contractView.days}
            contractJustCompleted={contractJustCompleted}
            streak={streak}
            league={league}
            recovery={recovery}
            unlockedFrames={unlockedFrames}
            activeFrameId={activeFrame?.id ?? null}
          />
        )}
      </main>

      {hasPlan && <RecalculateModal />}
      <FooterDisclaimer />
    </div>
  );
}
