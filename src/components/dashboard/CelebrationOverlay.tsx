'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { getSettings } from '@/lib/settings';
import { prefersReducedMotion } from '@/lib/a11y';

interface CelebrationOverlayProps {
  progress: number;
  /** Racha real de días (la flama del header usa el mismo valor). */
  streak: number;
  /** Abre el share card del día completo. */
  onShare?: () => void;
}

const BRAND_COLORS = ['#06b6d4', '#a3e635', '#ffffff'];
const STORAGE_PREFIX = 'td_celebration_';

function getTodayStorageKey(): string {
  return STORAGE_PREFIX + new Date().toISOString().split('T')[0];
}

function fireNeonConfetti() {
  const shared = {
    colors: BRAND_COLORS,
    shapes: ['circle', 'square'] as confetti.Shape[],
    ticks: 200,
    gravity: 0.9,
    drift: 0,
  };

  // Center burst from bottom — main explosion
  confetti({
    ...shared,
    particleCount: 90,
    spread: 65,
    origin: { x: 0.5, y: 0.9 },
    scalar: 1.3,
    startVelocity: 48,
  });

  // Bilateral side bursts — delayed for volume
  setTimeout(() => {
    confetti({
      ...shared,
      particleCount: 55,
      angle: 60,
      spread: 52,
      origin: { x: 0.05, y: 0.65 },
      startVelocity: 42,
    });
    confetti({
      ...shared,
      particleCount: 55,
      angle: 120,
      spread: 52,
      origin: { x: 0.95, y: 0.65 },
      startVelocity: 42,
    });
  }, 280);
}

export default function CelebrationOverlay({ progress, streak, onShare }: CelebrationOverlayProps) {
  const [visible, setVisible] = useState(false);
  const prevProgressRef = useRef(progress);

  // Lazy-initialize from localStorage — prevents re-firing on refresh
  const [firedToday] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(getTodayStorageKey()) === 'true';
  });
  const firedRef = useRef(firedToday);

  useEffect(() => {
    const prev = prevProgressRef.current;
    prevProgressRef.current = progress;

    // Only fire on the exact crossing from <100% to >=100%, once per day
    if (!firedRef.current && progress >= 1 && prev < 1) {
      firedRef.current = true;
      localStorage.setItem(getTodayStorageKey(), 'true');
      setVisible(true);
      // El confeti es opcional: respeta el toggle "Animaciones Neón" y la
      // preferencia de movimiento reducido del sistema operativo.
      if (getSettings().neonAnimations && !prefersReducedMotion()) fireNeonConfetti();
    }
  }, [progress]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="celebration-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVisible(false);
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="celebration-title"
            initial={{ scale: 0.8, opacity: 0, y: 28 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 14 }}
            transition={{ type: 'spring', stiffness: 280, damping: 22 }}
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-950/90 p-8 text-center shadow-2xl"
          >
            <h2 id="celebration-title" className="text-2xl font-black tracking-wider bg-gradient-to-r from-cyan-400 to-lime-400 bg-clip-text text-transparent mb-3">
              ¡DÍA COMPLETADO! 🔥
            </h2>

            <p className="text-sm text-slate-400 mb-8 leading-relaxed">
              {streak <= 0 ? (
                <>¡Cerraste todos tus anillos de hoy! Este es el comienzo. ¡Sigue así!</>
              ) : streak === 1 ? (
                <>
                  Arrancas una nueva racha de{' '}
                  <span className="font-bold text-white">1 día</span>. ¡Sigue así!
                </>
              ) : (
                <>
                  Mantienes tu racha de{' '}
                  <span className="font-bold text-white">{streak} días imparables</span>.{' '}
                  ¡Sigue así!
                </>
              )}
            </p>

            <div className="flex flex-col gap-3">
              {onShare && (
                <button
                  type="button"
                  onClick={() => {
                    setVisible(false);
                    onShare();
                  }}
                  className="w-full rounded-xl bg-lime-400 py-3 px-6 text-sm font-black text-zinc-950 transition-colors hover:bg-lime-300"
                >
                  COMPARTIR MI DÍA 📲
                </button>
              )}
              <button
                type="button"
                onClick={() => setVisible(false)}
                className="w-full rounded-xl border border-zinc-700 py-3 px-6 text-sm font-bold text-slate-300 transition-colors hover:text-white"
              >
                A DARLE DURO 💪
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
