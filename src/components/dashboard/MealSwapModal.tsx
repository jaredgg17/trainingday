'use client';

import { useCallback, useEffect, useState } from 'react';
import { X, ChefHat, RefreshCw, AlertCircle, Loader2, Check } from 'lucide-react';
import { swapMealInDatabase } from '@/app/dashboard/actions';
import { useDialog } from '@/hooks/useDialog';
import type { MealItem, MealSlot } from '@/types/dashboard';

interface MealSwapModalProps {
  dietId: string;
  mealSlot: MealSlot;
  mealLabel: string;
  currentMeal: MealItem;
  onClose: () => void;
}

function MacroChips({ meal }: { meal: MealItem }) {
  return (
    <div className="flex items-center gap-1.5">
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
  );
}

function OptionSkeleton() {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 animate-pulse space-y-2.5">
      <div className="h-3.5 w-4/5 rounded bg-slate-800" />
      <div className="h-3 w-1/3 rounded bg-slate-800" />
      <div className="flex gap-1.5">
        <div className="h-5 w-12 rounded-md bg-slate-800" />
        <div className="h-5 w-12 rounded-md bg-slate-800" />
        <div className="h-5 w-12 rounded-md bg-slate-800" />
      </div>
    </div>
  );
}

export default function MealSwapModal({
  dietId,
  mealSlot,
  mealLabel,
  currentMeal,
  onClose,
}: MealSwapModalProps) {
  const [options, setOptions] = useState<MealItem[] | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch('/api/swap-meal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mealType: mealLabel,
            currentName: currentMeal.name,
            calories: currentMeal.calories,
            protein_g: currentMeal.protein_g,
            carbs_g: currentMeal.carbs_g,
            fat_g: currentMeal.fat_g,
          }),
        });

        const data = await res.json();
        if (!res.ok || !Array.isArray(data.alternatives)) {
          throw new Error(data.error ?? 'Respuesta inválida');
        }
        if (!cancelled) setOptions(data.alternatives as MealItem[]);
      } catch {
        if (!cancelled) setError('El Chef de IA está saturado en este momento. Intenta de nuevo.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [attempt, mealLabel, currentMeal]);

  function handleRetry() {
    setError(null);
    setIsLoading(true);
    setOptions(null);
    setSelectedIndex(null);
    setAttempt((a) => a + 1);
  }

  const handleClose = useCallback(() => {
    if (isSaving) return;
    onClose();
  }, [isSaving, onClose]);

  const dialogRef = useDialog<HTMLDivElement>(true, handleClose);

  async function handleConfirm() {
    if (selectedIndex === null || !options || isSaving) return;
    setError(null);
    setIsSaving(true);

    try {
      const result = await swapMealInDatabase(dietId, mealSlot, options[selectedIndex]);
      if (!result.success) {
        setError(result.error ?? 'No se pudo guardar el cambio. Intenta de nuevo.');
        return;
      }
      onClose();
    } catch {
      setError('No se pudo guardar el cambio. Intenta de nuevo.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={handleClose} />

      {/* Panel */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="swap-title"
        className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950 p-6 shadow-2xl space-y-5 max-h-[85vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 id="swap-title" className="text-lg font-black text-white">
              Cambiar {mealLabel.toLowerCase()}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Mismas calorías y macros, distinto platillo.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500
              hover:bg-slate-800 hover:text-white transition-colors disabled:opacity-40"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Current meal */}
        <div className="rounded-xl border border-slate-800/60 bg-slate-900/50 p-3">
          <p className="text-[10px] font-bold tracking-widest text-slate-500 uppercase mb-1">
            Platillo actual
          </p>
          <p className="text-xs text-slate-400 line-clamp-2">{currentMeal.name}</p>
          <p className="text-xs text-slate-500 mt-1">
            {currentMeal.calories} kcal · P {currentMeal.protein_g}g · C {currentMeal.carbs_g}g · G {currentMeal.fat_g}g
          </p>
        </div>

        {/* Loading state */}
        {isLoading && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-cyan-400">
              <ChefHat size={16} className="animate-bounce" />
              <p className="text-sm font-semibold">El Chef de IA está cocinando opciones...</p>
            </div>
            <OptionSkeleton />
            <OptionSkeleton />
            <OptionSkeleton />
          </div>
        )}

        {/* Options */}
        {!isLoading && options && (
          <div className="space-y-2.5">
            {options.map((option, i) => {
              const isSelected = selectedIndex === i;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedIndex(i)}
                  disabled={isSaving}
                  className={`w-full rounded-xl border p-4 text-left transition-all duration-150 disabled:opacity-60 ${
                    isSelected
                      ? 'border-lime-400/40 bg-lime-400/5'
                      : 'border-slate-800 bg-slate-900 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`shrink-0 mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
                        isSelected
                          ? 'border-lime-400 bg-lime-400 text-black'
                          : 'border-slate-700 text-transparent'
                      }`}
                    >
                      <Check size={12} strokeWidth={3} />
                    </span>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <p className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                        {option.name}
                      </p>
                      <p className="text-xs text-slate-500">{option.calories} kcal</p>
                      <MacroChips meal={option} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Error + retry */}
        {!isLoading && error && (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-xl border border-red-800/50 bg-red-950/30 px-4 py-3">
              <AlertCircle size={14} className="text-red-400 mt-0.5 shrink-0" />
              <p className="text-xs text-red-400">{error}</p>
            </div>
            {!options && (
              <button
                type="button"
                onClick={handleRetry}
                className="w-full flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-700
                  bg-slate-900 text-sm font-semibold text-white hover:border-lime-400/50 hover:text-lime-400
                  transition-all active:scale-[0.98]"
              >
                <RefreshCw size={14} />
                Reintentar
              </button>
            )}
          </div>
        )}

        {/* Confirm */}
        {!isLoading && options && (
          <button
            type="button"
            onClick={handleConfirm}
            disabled={selectedIndex === null || isSaving}
            className="w-full flex h-12 items-center justify-center gap-2 rounded-xl bg-lime-400
              text-sm font-bold text-black hover:bg-lime-300 active:scale-[0.98] transition-all
              disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Guardando cambio…
              </>
            ) : (
              <>
                <RefreshCw size={15} />
                Confirmar cambio
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
