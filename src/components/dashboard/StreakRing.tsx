'use client';

import { useEffect, useRef, useState } from 'react';
import type { DailyLogData } from '@/types/dashboard';
import { useSettings } from '@/lib/settings';

interface StreakRingProps {
  dailyLog: DailyLogData;
  isRestDay: boolean;
}

const RADIUS = 54;
const STROKE_WIDTH = 12;
const SIZE = (RADIUS + STROKE_WIDTH) * 2 + 4; // 136
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;   // ≈ 339.3

function calcProgress(log: DailyLogData, isRestDay: boolean, waterTarget: number): number {
  // On rest days the workout portion is automatically 100% — there is nothing to complete
  const workout = isRestDay ? 1 : (log.workout_completed ? 1 : 0);
  const meals = log.meals_completed / 4;
  const water = Math.min(log.water_liters, waterTarget) / waterTarget;
  return (workout + meals + water) / 3;
}

// Discriminated union so TypeScript enforces the correct shape per entry
type RingPart =
  | { label: string; value: number; max: number; color: string; dot: string; kind: 'numeric' }
  | { label: string; color: string; dot: string; kind: 'rest' };

export default function StreakRing({ dailyLog, isRestDay }: StreakRingProps) {
  const { hydrationTarget: WATER_TARGET } = useSettings();
  const targetProgress = calcProgress(dailyLog, isRestDay, WATER_TARGET);
  const [progress, setProgress] = useState(0);
  const [burst, setBurst] = useState(false);
  const prevTargetRef = useRef(targetProgress);

  useEffect(() => {
    const timer = setTimeout(() => setProgress(targetProgress), 120);
    return () => clearTimeout(timer);
  }, [targetProgress]);

  // Burst glow when crossing 100%
  useEffect(() => {
    const prev = prevTargetRef.current;
    prevTargetRef.current = targetProgress;

    if (targetProgress >= 1 && prev < 1) {
      setBurst(true);
      const timer = setTimeout(() => setBurst(false), 700);
      return () => clearTimeout(timer);
    }
  }, [targetProgress]);

  const dashOffset = CIRCUMFERENCE * (1 - progress);
  const percent = Math.round(targetProgress * 100);

  const ringParts: RingPart[] = [
    isRestDay
      ? { label: 'Descanso', color: 'text-zinc-400', dot: 'bg-zinc-500', kind: 'rest' }
      : {
          label: 'Entreno',
          value: dailyLog.workout_completed ? 1 : 0,
          max: 1,
          color: 'text-lime-400',
          dot: 'bg-lime-400',
          kind: 'numeric',
        },
    {
      label: 'Comidas',
      value: dailyLog.meals_completed,
      max: 4,
      color: 'text-cyan-400',
      dot: 'bg-cyan-400',
      kind: 'numeric',
    },
    {
      label: 'Agua',
      value: Math.min(dailyLog.water_liters, WATER_TARGET),
      max: WATER_TARGET,
      color: 'text-sky-400',
      dot: 'bg-sky-400',
      kind: 'numeric',
    },
  ];

  return (
    <div className="flex flex-col items-center gap-5 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      {/* SVG Ring */}
      <div
        className={`relative flex items-center justify-center transition-transform duration-300 ${
          burst ? 'scale-105' : 'scale-100'
        }`}
      >
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="-rotate-90"
          style={burst ? { filter: 'drop-shadow(0 0 12px rgba(34, 211, 238, 0.6)) drop-shadow(0 0 6px rgba(163, 230, 53, 0.4))' } : undefined}
        >
          <defs>
            <linearGradient id="ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#a3e635" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
          </defs>
          {/* Track */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="#1e293b"
            strokeWidth={STROKE_WIDTH}
          />
          {/* Progress */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="url(#ring-gradient)"
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(0.4, 0, 0.2, 1)' }}
          />
        </svg>

        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-black text-white leading-none">{percent}%</span>
          <span className="text-xs text-slate-500 mt-0.5">del día</span>
        </div>
      </div>

      {/* Breakdown stats */}
      <div className="w-full grid grid-cols-3 gap-2">
        {ringParts.map((part) => (
          <div key={part.label} className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${part.dot}`} />
              <span className="text-xs text-slate-400">{part.label}</span>
            </div>
            {part.kind === 'rest' ? (
              <span className={`text-sm font-bold ${part.color}`}>✓</span>
            ) : (
              <span className={`text-sm font-bold ${part.color}`}>
                {part.value}
                <span className="text-slate-600 font-normal">/{part.max}</span>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
