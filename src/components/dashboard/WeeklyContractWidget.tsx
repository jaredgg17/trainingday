'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { ClipboardList, Trophy, Check } from 'lucide-react';
import { setWeeklyContract } from '@/app/dashboard/actions';
import {
  CONTRACT_GOAL_TYPES,
  CONTRACT_OPTION_LABELS,
  describeContract,
} from '@/lib/contracts';
import { getSettings } from '@/lib/settings';
import { prefersReducedMotion } from '@/lib/a11y';
import type { ContractGoalType, WeeklyContract, ContractDay } from '@/types/dashboard';

interface WeeklyContractWidgetProps {
  contract: WeeklyContract | null;
  days: ContractDay[];
  justCompleted: boolean;
}

const BRAND_COLORS = ['#06b6d4', '#a3e635', '#ffffff'];

function fireContractConfetti() {
  confetti({
    colors: BRAND_COLORS,
    particleCount: 110,
    spread: 75,
    origin: { x: 0.5, y: 0.7 },
    startVelocity: 45,
    ticks: 200,
  });
}

export default function WeeklyContractWidget({ contract, days, justCompleted }: WeeklyContractWidgetProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Estado del selector (solo cuando aún no hay contrato).
  const [goalType, setGoalType] = useState<ContractGoalType>('train_days');
  const [goalValue, setGoalValue] = useState(4);

  // Confeti al completar — una sola vez.
  const firedRef = useRef(false);
  useEffect(() => {
    if (justCompleted && !firedRef.current) {
      firedRef.current = true;
      if (getSettings().neonAnimations && !prefersReducedMotion()) fireContractConfetti();
    }
  }, [justCompleted]);

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const res = await setWeeklyContract({ goalType, goalValue });
      if (!res.success) setError(res.error ?? 'No se pudo guardar.');
    });
  }

  // ── Sin contrato: selector de objetivo ─────────────────────────────────
  if (!contract) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center gap-2 mb-4">
          <ClipboardList size={16} className="text-cyan-500" />
          <h3 className="text-sm font-black uppercase tracking-wider text-white">Contrato de la Semana</h3>
        </div>
        <p className="text-sm text-slate-400 mb-4">¿Cuál es tu objetivo esta semana?</p>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={goalType}
            onChange={(e) => setGoalType(e.target.value as ContractGoalType)}
            className="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm font-semibold text-white outline-none focus:border-cyan-500"
          >
            {CONTRACT_GOAL_TYPES.map((t) => (
              <option key={t} value={t}>
                {CONTRACT_OPTION_LABELS[t]}
              </option>
            ))}
          </select>
          <select
            value={goalValue}
            onChange={(e) => setGoalValue(Number(e.target.value))}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm font-semibold text-white outline-none focus:border-cyan-500"
          >
            {[2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n} días
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isPending}
            className="rounded-xl bg-lime-400 px-5 py-2.5 text-sm font-bold text-black hover:bg-lime-300 active:scale-[0.98] transition-all disabled:opacity-60"
          >
            {isPending ? 'Guardando…' : 'Confirmar'}
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-500">{describeContract(goalType, goalValue)}</p>
        {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      </div>
    );
  }

  // ── Con contrato: progreso + días ──────────────────────────────────────
  const pct = Math.min(100, Math.round((contract.currentProgress / contract.goalValue) * 100));
  const done = contract.isCompleted;

  return (
    <motion.div
      initial={false}
      animate={{ borderColor: done ? '#a3e635' : '#1e293b' }}
      className={`rounded-2xl border bg-slate-900 p-5 ${done ? 'shadow-[0_0_20px_rgba(163,230,53,0.15)]' : ''}`}
    >
      <div className="flex items-center justify-between gap-3 mb-1">
        <div className="flex items-center gap-2">
          <ClipboardList size={16} className={done ? 'text-lime-400' : 'text-cyan-500'} />
          <h3 className="text-sm font-black uppercase tracking-wider text-white">Contrato de la Semana</h3>
        </div>
        {done && (
          <span className="flex items-center gap-1 rounded-full bg-lime-400/10 border border-lime-400/30 px-2.5 py-1 text-xs font-bold text-lime-400">
            <Trophy size={12} />
            ¡CUMPLIDO!
          </span>
        )}
      </div>

      <p className="text-sm text-slate-300 mb-4">{describeContract(contract.goalType, contract.goalValue)}</p>

      {/* Barra de progreso */}
      <div className="mb-4">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-slate-500">Progreso</span>
          <span className={`font-bold ${done ? 'text-lime-400' : 'text-cyan-400'}`}>
            {contract.currentProgress} / {contract.goalValue} días
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className={`h-full rounded-full ${done ? 'bg-lime-400' : 'bg-gradient-to-r from-cyan-500 to-lime-400'}`}
          />
        </div>
      </div>

      {/* Desglose por día */}
      <div className="flex items-center justify-between gap-1">
        {days.map((d) => (
          <div key={d.key} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500">{d.label}</span>
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs ${
                d.achieved
                  ? 'bg-lime-400/15 text-lime-400'
                  : d.isFuture
                    ? 'bg-slate-800/50 text-slate-700'
                    : 'bg-slate-800 text-slate-600'
              }`}
            >
              {d.achieved ? <Check size={13} /> : '–'}
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}
