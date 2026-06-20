'use client';

import { useState, useTransition } from 'react';
import { motion } from 'framer-motion';
import { Minus, Plus, Droplets } from 'lucide-react';
import { updateWaterLiters } from '@/app/dashboard/actions';
import { useSettings } from '@/lib/settings';

interface HydrationWidgetProps {
  initial: number;
  /** Si no se pasa, se usa la meta global de Ajustes. */
  target?: number;
  onWaterChange?: (liters: number) => void;
}

const STEP = 0.25;
const MAX_LITERS = 5;

export default function HydrationWidget({ initial, target: targetProp, onWaterChange }: HydrationWidgetProps) {
  const { hydrationTarget } = useSettings();
  const target = targetProp ?? hydrationTarget;
  const [liters, setLiters] = useState(initial);
  const [isPending, startTransition] = useTransition();

  function handleChange(newValue: number) {
    const clamped = Math.round(Math.max(0, Math.min(MAX_LITERS, newValue)) / STEP) * STEP;
    setLiters(clamped);
    onWaterChange?.(clamped);
    startTransition(() => {
      updateWaterLiters(clamped);
    });
  }

  const pct = Math.min(liters / target, 1);
  const isGoalMet = liters >= target;
  const remaining = Math.max(0, target - liters);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <p className="text-xs font-bold tracking-widest text-cyan-500 uppercase mb-0.5">Hidratación</p>
          <h3 className="text-base font-black text-white">Agua del día</h3>
        </div>
        <Droplets
          size={22}
          className={`transition-colors ${isGoalMet ? 'text-cyan-500' : 'text-slate-600'}`}
        />
      </div>

      {/* Counter */}
      <div className="mb-4 text-center">
        <span className="text-4xl font-black text-white leading-none">
          {liters.toFixed(2)}
        </span>
        <span className="text-slate-500 text-base ml-1.5">/ {target}L</span>
      </div>

      {/* Botones gigantes a los lados de la barra de progreso cyan */}
      <div className="flex items-center gap-3 mb-3">
        <motion.button
          type="button"
          onClick={() => handleChange(liters - STEP)}
          disabled={liters <= 0 || isPending}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 400, damping: 25 }}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-slate-700
            bg-slate-800 text-slate-300 select-none touch-manipulation
            hover:border-slate-500 hover:text-white transition-colors
            disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Restar 0.25 litros"
        >
          <Minus size={26} />
        </motion.button>

        <div className="flex-1">
          <div className="h-3 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-cyan-500 transition-all duration-500"
              style={{ width: `${pct * 100}%` }}
            />
          </div>
        </div>

        <motion.button
          type="button"
          onClick={() => handleChange(liters + STEP)}
          disabled={liters >= MAX_LITERS || isPending}
          whileTap={{ scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 400, damping: 25 }}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-cyan-500 text-black
            select-none touch-manipulation hover:bg-cyan-400 transition-colors
            disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Sumar 0.25 litros"
        >
          <Plus size={26} />
        </motion.button>
      </div>

      {/* Status */}
      <p className="text-xs text-slate-500 text-center">
        {isGoalMet
          ? '¡Meta de hidratación alcanzada!'
          : `Te faltan ${remaining.toFixed(2)}L para tu meta.`}
      </p>
    </div>
  );
}
