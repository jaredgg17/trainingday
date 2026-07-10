'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ringState, type RingState } from '@/lib/food';
import type { MacroTotals } from '@/types/dashboard';

interface MacroRingsProps {
  /** Objetivo diario de macros de la dieta activa (g). */
  target: { protein_g: number; carbs_g: number; fat_g: number };
  /** Macros consumidos hoy (comidas completadas + aperitivos). */
  consumed: MacroTotals;
  /** Objetivo calórico diario de la dieta activa. */
  dailyCalories: number;
}

const RADIUS = 40;
const STROKE_WIDTH = 9;
const SIZE = (RADIUS + STROKE_WIDTH) * 2 + 4;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// El color del anillo refleja el ESTADO (decisión 1): verde / ámbar / rojo.
const STATE_STROKE: Record<RingState, string> = {
  ok: '#a3e635', // lime-400
  near: '#fbbf24', // amber-400
  over: '#f87171', // red-400
};
const STATE_TEXT: Record<RingState, string> = {
  ok: 'text-lime-400',
  near: 'text-amber-400',
  over: 'text-red-400',
};

function MacroRing({
  label,
  consumed,
  target,
}: {
  label: string;
  consumed: number;
  target: number;
}) {
  const state = ringState(consumed, target);
  const ratio = target > 0 ? consumed / target : consumed > 0 ? 1 : 0;
  const fill = Math.min(ratio, 1);
  const percent = Math.round(ratio * 100);

  // Animación de llenado (mismo patrón que StreakRing).
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setProgress(fill), 100);
    return () => clearTimeout(t);
  }, [fill]);

  const dashOffset = CIRCUMFERENCE * (1 - progress);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative flex items-center justify-center">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="-rotate-90">
          {/* Pista */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="#1e293b"
            strokeWidth={STROKE_WIDTH}
          />
          {/* Progreso */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={STATE_STROKE[state]}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 1s cubic-bezier(0.4, 0, 0.2, 1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`text-lg font-black leading-none ${STATE_TEXT[state]}`}>{percent}%</span>
        </div>
      </div>
      <div className="text-center">
        <p className="text-xs font-semibold text-slate-300">{label}</p>
        <p className="text-[11px] text-slate-500">
          <span className="font-semibold text-white">{Math.round(consumed)}</span>
          {' / '}
          {Math.round(target)} g
        </p>
      </div>
    </div>
  );
}

export default function MacroRings({ target, consumed, dailyCalories }: MacroRingsProps) {
  const anyOver =
    ringState(consumed.protein_g, target.protein_g) === 'over' ||
    ringState(consumed.carbs_g, target.carbs_g) === 'over' ||
    ringState(consumed.fat_g, target.fat_g) === 'over';

  const calState = ringState(consumed.calories, dailyCalories);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-widest text-lime-400">
            Macros del día
          </p>
          <h3 className="text-xl font-black text-white">Tu progreso total</h3>
        </div>
        <div className="text-right">
          <p className={`text-2xl font-black ${STATE_TEXT[calState]}`}>
            {Math.round(consumed.calories)}
          </p>
          <p className="text-xs text-slate-400">
            de <span className="font-semibold text-white">{Math.round(dailyCalories)}</span> kcal
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <MacroRing label="Proteína" consumed={consumed.protein_g} target={target.protein_g} />
        <MacroRing label="Carbos" consumed={consumed.carbs_g} target={target.carbs_g} />
        <MacroRing label="Grasa" consumed={consumed.fat_g} target={target.fat_g} />
      </div>

      <p className="mt-4 text-center text-[11px] text-slate-500">
        Consumido / objetivo (g) · incluye comidas completadas y aperitivos
      </p>

      {anyOver && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-red-400" />
          <p className="text-xs text-red-300">
            Te pasaste de algún macro objetivo. Estás afectando tu plan: considera ajustar tus
            próximas comidas del día.
          </p>
        </div>
      )}
    </div>
  );
}
