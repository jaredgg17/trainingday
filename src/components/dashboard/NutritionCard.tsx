'use client';

import { useState, useTransition } from 'react';
import { ChevronDown, ChevronUp, CheckCircle2, UtensilsCrossed, RefreshCw, Sun, Utensils, Moon, Apple } from 'lucide-react';
import { updateMealsCompleted } from '@/app/dashboard/actions';
import MealSwapModal from './MealSwapModal';
import type { DietDay, MealItem, MealSlot } from '@/types/dashboard';

interface NutritionCardProps {
  todayDiet: DietDay | null;
  dailyCalories: number;
  macros: { protein_g: number; carbs_g: number; fat_g: number } | null;
  /** Slots realmente marcados hoy (fuente de verdad del checked state, en cualquier orden). */
  completedMeals: MealSlot[];
  dietId: string | null;
  onMealsChange?: (mealKeys: MealSlot[]) => void;
}

const MEAL_KEYS: {
  key: MealSlot;
  label: string;
  tag: string;
  tagColor: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { key: 'breakfast', label: 'DESAYUNO', tag: 'Mañana', tagColor: 'bg-amber-400/15 text-amber-400 border-amber-400/30', Icon: Sun },
  { key: 'lunch', label: 'COMIDA', tag: 'Mediodía', tagColor: 'bg-lime-400/15 text-lime-400 border-lime-400/30', Icon: Utensils },
  { key: 'dinner', label: 'CENA', tag: 'Noche', tagColor: 'bg-indigo-400/15 text-indigo-400 border-indigo-400/30', Icon: Moon },
  { key: 'snack', label: 'SNACKS / EXTRAS', tag: 'Extra', tagColor: 'bg-pink-400/15 text-pink-400 border-pink-400/30', Icon: Apple },
];

function MacroBar({
  label,
  value,
  max,
  color,
  unit = 'g',
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  unit?: string;
}) {
  const pct = Math.min((value / Math.max(max, 1)) * 100, 100);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="font-semibold text-white">
          {value}
          <span className="text-slate-500 font-normal">{unit}</span>
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full ${color} transition-all duration-700`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function MealRow({
  meal,
  label,
  tag,
  tagColor,
  Icon,
  checked,
  onToggle,
  onSwap,
}: {
  meal: MealItem;
  label: string;
  tag: string;
  tagColor: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
  checked: boolean;
  onToggle: () => void;
  onSwap?: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="border-t border-slate-800 first:border-t-0">
      {/* Meal type header badge */}
      <div className="flex items-center gap-2 px-4 pt-3 pb-1">
        <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-black tracking-wider ${tagColor}`}>
          <Icon size={11} />
          {label}
        </span>
        <span className="text-xs text-slate-600">{tag}</span>
      </div>

      <div className="flex items-center gap-3 px-4 pb-3">
        {/* Check */}
        <button
          type="button"
          onClick={onToggle}
          className={`shrink-0 flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
            checked
              ? 'border-lime-400 bg-lime-400/10 text-lime-400'
              : 'border-slate-700 text-transparent hover:border-slate-500'
          }`}
        >
          <CheckCircle2 size={14} />
        </button>

        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold transition-colors leading-snug ${open ? 'whitespace-normal break-words' : 'truncate'} ${checked ? 'text-slate-500 line-through' : 'text-white'}`}>
            {meal.name}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{meal.calories} kcal</p>
        </div>

        {/* Macro chips */}
        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <span className="rounded-md bg-cyan-500/10 px-1.5 py-0.5 text-xs font-bold text-cyan-400">
            P {meal.protein_g}g
          </span>
          <span className="rounded-md bg-lime-400/10 px-1.5 py-0.5 text-xs font-bold text-lime-400">
            C {meal.carbs_g}g
          </span>
          <span className="rounded-md bg-orange-400/10 px-1.5 py-0.5 text-xs font-bold text-orange-400">
            G {meal.fat_g}g
          </span>
        </div>

        {/* Swap meal */}
        {onSwap && (
          <button
            type="button"
            onClick={onSwap}
            className="shrink-0 flex items-center gap-1 rounded-lg border border-slate-800 px-2 py-1
              text-xs font-semibold text-slate-500 hover:border-cyan-500/40 hover:text-cyan-400
              transition-colors active:scale-[0.96]"
            aria-label={`Cambiar ${label.toLowerCase()}`}
          >
            <RefreshCw size={12} />
            <span className="hidden sm:inline">Cambiar</span>
          </button>
        )}

        {/* Expand: full name + mobile macros */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="shrink-0 text-slate-500 hover:text-slate-300 transition-colors"
          aria-label={open ? 'Contraer' : 'Ver completo'}
        >
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {/* Macro expansion on mobile */}
      {open && (
        <div className="sm:hidden flex gap-2 px-4 pb-3 pl-13">
          <span className="rounded-md bg-cyan-500/10 px-2 py-1 text-xs font-bold text-cyan-400">
            P {meal.protein_g}g
          </span>
          <span className="rounded-md bg-lime-400/10 px-2 py-1 text-xs font-bold text-lime-400">
            C {meal.carbs_g}g
          </span>
          <span className="rounded-md bg-orange-400/10 px-2 py-1 text-xs font-bold text-orange-400">
            G {meal.fat_g}g
          </span>
        </div>
      )}
    </div>
  );
}

export default function NutritionCard({
  todayDiet,
  dailyCalories,
  macros,
  completedMeals,
  dietId,
  onMealsChange,
}: NutritionCardProps) {
  // Initialize checked meals from the exact slots marked in the DB (any order).
  const [checkedMeals, setCheckedMeals] = useState<boolean[]>(
    MEAL_KEYS.map(({ key }) => completedMeals.includes(key))
  );
  const [, startTransition] = useTransition();
  const [swapTarget, setSwapTarget] = useState<{ key: MealSlot; label: string } | null>(null);

  function toggleMeal(index: number) {
    const next = [...checkedMeals];
    next[index] = !next[index];
    setCheckedMeals(next);
    const newKeys = MEAL_KEYS.filter((_, i) => next[i]).map((m) => m.key);
    onMealsChange?.(newKeys);
    startTransition(() => {
      updateMealsCompleted(newKeys);
    });
  }

  if (!todayDiet || !macros) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 flex items-center gap-3">
        <UtensilsCrossed className="text-slate-600" size={24} />
        <p className="text-slate-500 text-sm">No hay menú disponible para hoy.</p>
      </div>
    );
  }

  // Calculate consumed macros based on checked meals
  const consumed = MEAL_KEYS.reduce(
    (acc, { key }, i) => {
      if (checkedMeals[i] && todayDiet[key]) {
        const m = todayDiet[key];
        return {
          calories: acc.calories + m.calories,
          protein_g: acc.protein_g + m.protein_g,
          carbs_g: acc.carbs_g + m.carbs_g,
          fat_g: acc.fat_g + m.fat_g,
        };
      }
      return acc;
    },
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
  );

  const calPct = Math.min((consumed.calories / Math.max(dailyCalories, 1)) * 100, 100);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
      {/* Header */}
      <div className="p-5 border-b border-slate-800">
        <div className="flex items-end justify-between mb-4">
          <div>
            <p className="text-xs font-bold tracking-widest text-cyan-500 uppercase mb-1">Nutrición</p>
            <h3 className="text-xl font-black text-white">Menú de Hoy</h3>
          </div>
          <div className="text-right">
            <p className="text-2xl font-black text-white">{consumed.calories}</p>
            <p className="text-xs text-slate-400">
              de <span className="text-white font-semibold">{dailyCalories}</span> kcal
            </p>
          </div>
        </div>

        {/* Calorie bar */}
        <div className="space-y-1 mb-4">
          <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-lime-400 to-cyan-500 transition-all duration-700"
              style={{ width: `${calPct}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 text-right">{Math.round(calPct)}% del objetivo diario</p>
        </div>

        {/* Macros */}
        <div className="grid grid-cols-3 gap-3">
          <MacroBar
            label="Proteínas"
            value={consumed.protein_g}
            max={macros.protein_g}
            color="bg-cyan-500"
          />
          <MacroBar
            label="Carbos"
            value={consumed.carbs_g}
            max={macros.carbs_g}
            color="bg-lime-400"
          />
          <MacroBar
            label="Grasas"
            value={consumed.fat_g}
            max={macros.fat_g}
            color="bg-orange-400"
          />
        </div>
      </div>

      {/* Meals */}
      <div>
        {MEAL_KEYS.map(({ key, label, tag, tagColor, Icon }, i) =>
          todayDiet[key] ? (
            <MealRow
              key={key}
              meal={todayDiet[key]}
              label={label}
              tag={tag}
              tagColor={tagColor}
              Icon={Icon}
              checked={checkedMeals[i]}
              onToggle={() => toggleMeal(i)}
              onSwap={dietId ? () => setSwapTarget({ key, label }) : undefined}
            />
          ) : null
        )}
      </div>

      {/* Swap modal */}
      {swapTarget && dietId && todayDiet[swapTarget.key] && (
        <MealSwapModal
          dietId={dietId}
          mealSlot={swapTarget.key}
          mealLabel={swapTarget.label}
          currentMeal={todayDiet[swapTarget.key]}
          onClose={() => setSwapTarget(null)}
        />
      )}
    </div>
  );
}
