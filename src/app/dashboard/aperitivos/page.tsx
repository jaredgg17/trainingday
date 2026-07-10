import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { auth } from '@/auth';
import pool from '@/lib/db';
import { sumMacros, dayPlannedTotals } from '@/lib/food';
import { getTodayFoodLogs } from '@/app/dashboard/actions';
import BrandLogo from '@/components/ui/BrandLogo';
import MacroRings from '@/components/dashboard/MacroRings';
import FoodScanner from '@/components/dashboard/FoodScanner';
import FoodLogList from '@/components/dashboard/FoodLogList';
import type { DietDay, MealItem, MealSlot, MacroTotals } from '@/types/dashboard';

const DAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

async function getAperitivosData(userId: string) {
  const todayKey = DAYS_ES[new Date().getDay()];

  const [dietResult, logResult, foodLogs] = await Promise.all([
    pool.query(
      `SELECT diet_data FROM diets
       WHERE user_id = $1 AND is_active = true
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    ),
    pool.query(
      `SELECT meals_completed, completed_meals FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
      [userId]
    ),
    getTodayFoodLogs(),
  ]);

  let hasPlan = false;
  let dailyCalories = 0;
  let target = { protein_g: 0, carbs_g: 0, fat_g: 0 };
  let completedMeals: MealItem[] = [];

  if (dietResult.rows.length > 0) {
    hasPlan = true;
    const dietData = dietResult.rows[0].diet_data as {
      daily_calories: number;
      macros: { protein_g: number; carbs_g: number; fat_g: number };
      days: Record<string, DietDay>;
    };
    const completedSlots: MealSlot[] = logResult.rows[0]?.completed_meals ?? [];
    const todayDiet = dietData.days?.[todayKey] ?? null;
    // Objetivo de HOY = suma de las 4 comidas planeadas de hoy, no el promedio
    // semanal (`dietData.daily_calories`/`macros`).
    const todayTargetTotals = dayPlannedTotals(todayDiet);
    dailyCalories = todayTargetTotals.calories;
    target = { protein_g: todayTargetTotals.protein_g, carbs_g: todayTargetTotals.carbs_g, fat_g: todayTargetTotals.fat_g };
    if (todayDiet) {
      completedMeals = completedSlots
        .map((slot) => todayDiet[slot])
        .filter((m): m is MealItem => Boolean(m));
    }
  }

  const consumed: MacroTotals = sumMacros(foodLogs, completedMeals);

  return { hasPlan, dailyCalories, target, consumed, foodLogs };
}

export default async function AperitivosPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/onboarding');

  const { hasPlan, dailyCalories, target, consumed, foodLogs } = await getAperitivosData(
    session.user.id
  );

  return (
    <div className="min-h-[100dvh] bg-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-800/60 bg-slate-950/90 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
          <BrandLogo
            logoSize={26}
            showTextOnMobile
            textClass="font-bold tracking-wide text-base sm:text-xl text-lime-400"
          />
          <Link
            href="/dashboard"
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs
              font-semibold text-slate-400 transition-colors hover:border-slate-700 hover:text-white"
          >
            <ArrowLeft size={14} />
            Volver al panel
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-black text-white sm:text-3xl">Aperitivos</h1>
          <p className="mt-1 text-sm text-slate-400">
            Registra lo que comes fuera de tu plan y mantén tus macros bajo control.
          </p>
        </div>

        {!hasPlan ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
            <p className="text-slate-400">
              Necesitas un plan activo para ver tus macros. Completa el onboarding primero.
            </p>
            <Link
              href="/dashboard"
              className="mt-4 inline-block rounded-xl bg-lime-400 px-5 py-2.5 text-sm font-bold text-slate-950
                transition-colors hover:bg-lime-300"
            >
              Ir al panel
            </Link>
          </div>
        ) : (
          <>
            <MacroRings target={target} consumed={consumed} dailyCalories={dailyCalories} />
            <FoodScanner />
            <FoodLogList logs={foodLogs} />
          </>
        )}
      </main>
    </div>
  );
}
