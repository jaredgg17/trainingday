'use client';

import { useState, useTransition } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Gift, Sparkles, Snowflake, Zap } from 'lucide-react';
import { openDailyChest } from '@/app/dashboard/recovery-actions';
import { getSettings } from '@/lib/settings';
import { prefersReducedMotion } from '@/lib/a11y';
import AvatarFrame from './AvatarFrame';
import type { ChestReward } from '@/types/dashboard';

const BRAND_COLORS = ['#06b6d4', '#a3e635', '#ffffff'];

/** Celebración un poco mayor al desbloquear un marco (pocos disparos de confeti). */
function fireFrameConfetti() {
  const shared = { colors: BRAND_COLORS, ticks: 160, gravity: 0.9, scalar: 1.1 } as const;
  confetti({ ...shared, particleCount: 60, spread: 70, origin: { x: 0.5, y: 0.6 }, startVelocity: 42 });
  setTimeout(() => {
    confetti({ ...shared, particleCount: 28, angle: 60, spread: 55, origin: { x: 0.2, y: 0.7 } });
    confetti({ ...shared, particleCount: 28, angle: 120, spread: 55, origin: { x: 0.8, y: 0.7 } });
  }, 200);
}

const reveal = {
  initial: { opacity: 0, scale: 0.9 },
  animate: { opacity: 1, scale: 1 },
  transition: { type: 'spring' as const, stiffness: 260, damping: 20 },
};

function ChestResult({ reward }: { reward: ChestReward }) {
  const base = 'rounded-xl border p-4 text-center';

  if (reward.type === 'xp') {
    return (
      <motion.div {...reveal} className={`${base} border-lime-400/30 bg-lime-400/10`}>
        <div className="flex items-center justify-center gap-2 text-lime-400">
          <Zap size={18} />
          <span className="text-lg font-black">+{reward.xpAmount} XP extra</span>
        </div>
        <p className="mt-1 text-xs text-lime-300/70">¡Premio del cofre reclamado!</p>
      </motion.div>
    );
  }

  if (reward.type === 'streak_freeze') {
    return (
      <motion.div {...reveal} className={`${base} border-cyan-500/30 bg-cyan-500/10`}>
        <div className="flex items-center justify-center gap-2 text-cyan-300">
          <Snowflake size={18} />
          <span className="text-base font-black">¡Ganaste un Amuleto de Racha! 🧊</span>
        </div>
        <p className="mt-1 text-xs text-cyan-200/70">Úsalo para proteger tu racha un día sin actividad.</p>
      </motion.div>
    );
  }

  if (reward.type === 'frame') {
    return (
      <motion.div {...reveal} className={`${base} border-fuchsia-400/30 bg-fuchsia-400/10`}>
        <div className="flex flex-col items-center gap-2">
          <AvatarFrame gradientClasses={reward.frame?.gradientClasses}>
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-900">
              <Sparkles size={20} className="text-fuchsia-300" />
            </div>
          </AvatarFrame>
          <span className="text-sm font-black text-white">¡Nuevo marco desbloqueado!</span>
          {reward.frame && (
            <span className="text-xs font-semibold text-fuchsia-200">{reward.frame.name}</span>
          )}
          <span className="text-[11px] text-slate-500">Equípalo en Ajustes.</span>
        </div>
      </motion.div>
    );
  }

  // 'none'
  return (
    <motion.div {...reveal} className={`${base} border-slate-700 bg-slate-800/40`}>
      <p className="text-sm font-semibold text-slate-300">Sigue participando 💪</p>
      <p className="mt-1 text-xs text-slate-500">Mañana puede tocarte algo mejor.</p>
    </motion.div>
  );
}

interface RestDayChestProps {
  /** Resultado ya guardado hoy (muestra el premio sin poder volver a abrir). */
  initialResult?: ChestReward | null;
  onOpened?: (reward: ChestReward) => void;
}

export default function RestDayChest({ initialResult = null, onOpened }: RestDayChestProps) {
  const [result, setResult] = useState<ChestReward | null>(initialResult);
  const [error, setError] = useState<string | null>(null);
  const [isOpening, startOpening] = useTransition();

  function handleOpen() {
    if (isOpening || result) return;
    setError(null);
    startOpening(async () => {
      try {
        const reward = await openDailyChest();
        setResult(reward);
        onOpened?.(reward);
        if (reward.type === 'frame' && getSettings().neonAnimations && !prefersReducedMotion()) {
          fireFrameConfetti();
        }
      } catch {
        setError('No se pudo abrir el cofre. Intenta de nuevo.');
      }
    });
  }

  if (result) return <ChestResult reward={result} />;

  return (
    <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-4 text-center">
      <p className="mb-3 text-xs font-semibold text-cyan-300">
        ¡Reto completado! Abre tu cofre de recuperación
      </p>
      <motion.button
        type="button"
        onClick={handleOpen}
        disabled={isOpening}
        aria-label="Abrir cofre de recuperación"
        className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-lime-400/40 bg-gradient-to-tr from-slate-800 to-slate-900 text-lime-400 disabled:opacity-60"
        animate={{
          y: [0, -6, 0],
          boxShadow: ['0 0 0px rgba(163,230,53,0)', '0 0 18px rgba(163,230,53,0.4)', '0 0 0px rgba(163,230,53,0)'],
        }}
        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        whileTap={{ scale: 0.92 }}
      >
        <Gift size={34} className={isOpening ? 'animate-pulse' : ''} />
      </motion.button>
      <p className="mt-3 text-[11px] text-slate-500">
        {isOpening ? 'Abriendo…' : 'Toca el cofre para reclamar tu premio'}
      </p>
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
    </div>
  );
}
