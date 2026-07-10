'use client';

import { Flame } from 'lucide-react';
import { getMusclesForFocus } from '@/lib/muscle-map';
import MuscleSVG from './MuscleSVG';
import type { WorkoutDay } from '@/types/dashboard';

interface MuscleHeatMapProps {
  todayFocus: string; // WorkoutDay.focus del día de hoy
  weekRoutineData: Record<string, unknown> | null; // routineData completo
  completedDays: string[]; // ej. ['lunes', 'miercoles'] — días completados esta semana
}

export default function MuscleHeatMap({ todayFocus, weekRoutineData, completedDays }: MuscleHeatMapProps) {
  const todayMuscles = getMusclesForFocus(todayFocus);

  // Músculos iluminados por los demás días completados de la semana.
  const weekMuscles: string[] = [];
  if (weekRoutineData) {
    for (const dayKey of completedDays) {
      const day = weekRoutineData[dayKey] as WorkoutDay | undefined;
      if (day?.focus) weekMuscles.push(...getMusclesForFocus(day.focus));
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Flame size={15} className="text-cyan-500" />
          <h3 className="text-sm font-black uppercase tracking-wider text-white">Mapa Muscular</h3>
        </div>
        <span className="text-xs text-slate-500 truncate max-w-[50%]" title={todayFocus}>
          {todayFocus}
        </span>
      </div>

      <div className="px-5 py-5">
        <MuscleSVG todayMuscles={todayMuscles} weekMuscles={weekMuscles} />
      </div>

      {/* Leyenda */}
      <div className="flex items-center justify-center gap-5 border-t border-slate-800 px-5 py-3">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-cyan-500 shadow-[0_0_6px_#06b6d4]" />
          <span className="text-[11px] text-slate-400">Hoy</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-lime-400/45" />
          <span className="text-[11px] text-slate-400">Esta semana</span>
        </div>
      </div>
    </div>
  );
}
