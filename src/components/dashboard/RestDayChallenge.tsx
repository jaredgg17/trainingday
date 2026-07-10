'use client';

import { useState, useTransition } from 'react';
import { Wind } from 'lucide-react';
import WorkoutFocusMode from './WorkoutFocusMode';
import RestDayChest from './RestDayChest';
import { RECOVERY_ROUTINE } from '@/lib/recovery-routine';
import { completeRecoveryChallenge } from '@/app/dashboard/recovery-actions';
import type { ChestReward, RecoveryStatus } from '@/types/dashboard';

/**
 * Sub-sección "Reto de Recuperación Activa" que vive dentro del bloque de día de
 * descanso de WorkoutCard. Reutiliza `WorkoutFocusMode` con la `RECOVERY_ROUTINE`
 * sintética; al completarla otorga el XP de entrenamiento y desbloquea el cofre.
 */
export default function RestDayChallenge({ recovery }: { recovery: RecoveryStatus }) {
  const [completed, setCompleted] = useState(recovery.challengeCompletedToday);
  const [chestResult, setChestResult] = useState<ChestReward | null>(recovery.chestResultToday);
  const [showFocus, setShowFocus] = useState(false);
  const [, startTransition] = useTransition();

  function handleFocusComplete() {
    setShowFocus(false);
    setCompleted(true);
    // El server valida server-side que hoy es día de descanso y da los +50 XP.
    startTransition(async () => {
      await completeRecoveryChallenge();
    });
  }

  return (
    <>
      {!completed ? (
        <div className="rounded-xl border border-lime-400/25 bg-lime-400/5 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-lime-400/10 text-lime-400">
              <Wind size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">Reto de Recuperación Activa</p>
              <p className="mt-0.5 text-xs text-slate-400">
                Gana los <span className="font-bold text-lime-400">+50 XP</span> de hoy con un reto de
                recuperación (8 min).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowFocus(true)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-lime-400 py-2.5 text-sm font-bold text-black transition-colors hover:bg-lime-300 active:scale-[0.98]"
          >
            <Wind size={15} />
            Empezar estiramientos
          </button>
        </div>
      ) : (
        <RestDayChest initialResult={chestResult} onOpened={setChestResult} />
      )}

      {showFocus && (
        <WorkoutFocusMode
          workout={RECOVERY_ROUTINE}
          onClose={() => setShowFocus(false)}
          onComplete={handleFocusComplete}
        />
      )}
    </>
  );
}
