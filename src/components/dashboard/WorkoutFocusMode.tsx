'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Check, SkipForward, Trophy, Dumbbell, ExternalLink, Search } from 'lucide-react';
import { buildGoogleSearchUrl } from '@/lib/exercise-search';
import type { WorkoutDay } from '@/types/dashboard';

interface WorkoutFocusModeProps {
  workout: WorkoutDay;
  onClose: () => void;
  onComplete: (completedExercises: boolean[]) => void;
}

type Phase = 'active' | 'rest' | 'done';

// Radio del timer circular y su circunferencia (para stroke-dasharray).
const RADIUS = 86;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Reproduce un audio opcional; si el archivo no existe, falla en silencio. */
function safePlay(ref: React.RefObject<HTMLAudioElement | null>) {
  const el = ref.current;
  if (!el) return;
  try {
    el.currentTime = 0;
    void el.play().catch(() => {});
  } catch {
    /* sin sonido: no pasa nada */
  }
}

export default function WorkoutFocusMode({ workout, onClose, onComplete }: WorkoutFocusModeProps) {
  const exercises = workout.exercises;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('active');
  const [restRemaining, setRestRemaining] = useState(0);
  const [restTotal, setRestTotal] = useState(0);

  // Series completadas por ejercicio (matriz booleana).
  const [seriesDone, setSeriesDone] = useState<boolean[][]>(() =>
    exercises.map((ex) => Array(Math.max(ex.sets, 1)).fill(false)),
  );

  const restSound = useRef<HTMLAudioElement | null>(null);
  const doneSound = useRef<HTMLAudioElement | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Espejo de seriesDone para leer el valor actual dentro de callbacks estables.
  const seriesDoneRef = useRef(seriesDone);
  useEffect(() => {
    seriesDoneRef.current = seriesDone;
  }, [seriesDone]);

  useEffect(() => {
    restSound.current = new Audio('/sounds/rest-start.mp3');
    doneSound.current = new Audio('/sounds/workout-done.mp3');
  }, []);

  const current = exercises[currentIndex];
  const totalExercises = exercises.length;

  // ── Lógica de finalización ─────────────────────────────────────────────
  const finish = useCallback(() => {
    safePlay(doneSound);
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([120, 60, 120]);
    setPhase('done');
  }, []);

  const handleConfirmComplete = useCallback(() => {
    // Un ejercicio cuenta como completado si todas sus series están marcadas.
    onComplete(seriesDone.map((sets) => sets.every(Boolean)));
  }, [onComplete, seriesDone]);

  // ── Temporizador de descanso ───────────────────────────────────────────
  const clearTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const endRest = useCallback(() => {
    clearTimer();
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(200);
    // Si el ejercicio actual ya tiene todas sus series hechas, avanza al siguiente.
    setCurrentIndex((i) => {
      const allSetsDone = seriesDoneRef.current[i]?.every(Boolean);
      return allSetsDone && i < totalExercises - 1 ? i + 1 : i;
    });
    setPhase('active');
  }, [clearTimer, totalExercises]);

  const startRest = useCallback(
    (seconds: number) => {
      if (seconds <= 0) {
        setPhase('active');
        return;
      }
      safePlay(restSound);
      setRestTotal(seconds);
      setRestRemaining(seconds);
      setPhase('rest');
    },
    [],
  );

  // Cuenta atrás del descanso.
  useEffect(() => {
    if (phase !== 'rest') return;
    intervalRef.current = setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 1) {
          // Defer el cambio de fase fuera del setState updater.
          queueMicrotask(endRest);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return clearTimer;
  }, [phase, endRest, clearTimer]);

  // Vibración suave en los últimos 3 segundos.
  useEffect(() => {
    if (phase === 'rest' && restRemaining > 0 && restRemaining <= 3) {
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(40);
    }
  }, [phase, restRemaining]);

  // ── Acciones del usuario ───────────────────────────────────────────────
  function completeSeries(setIndex: number) {
    let allDoneNow = false;
    setSeriesDone((prev) => {
      const next = prev.map((s) => [...s]);
      next[currentIndex][setIndex] = true;
      allDoneNow = next.every((sets) => sets.every(Boolean));
      return next;
    });

    const isLastSeriesOfExercise = setIndex === current.sets - 1;
    const isLastExercise = currentIndex === totalExercises - 1;

    if (allDoneNow || (isLastSeriesOfExercise && isLastExercise)) {
      finish();
    } else if (isLastSeriesOfExercise) {
      // Pasa al siguiente ejercicio tras el descanso.
      startRest(current.rest_seconds);
    } else {
      startRest(current.rest_seconds);
    }
  }

  function skipRest() {
    // endRest pasa la fase a 'active'; el efecto de cambio de fase avanza
    // al siguiente ejercicio si el actual ya tiene todas las series hechas.
    endRest();
  }

  function goToExercise(index: number) {
    if (index < 0 || index >= totalExercises) return;
    clearTimer();
    setCurrentIndex(index);
    setPhase('active');
  }

  // Limpieza al desmontar.
  useEffect(() => clearTimer, [clearTimer]);

  const restProgress = restTotal > 0 ? restRemaining / restTotal : 0;
  const isLowTime = restRemaining <= 10;
  const completedCount = seriesDone.filter((sets) => sets.every(Boolean)).length;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      {/* Top bar */}
      <div className="flex items-center justify-between px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar modo enfoque"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-slate-400 hover:text-white transition-colors"
        >
          <X size={18} />
        </button>
        <span className="text-sm font-bold text-slate-400">
          Ejercicio {Math.min(currentIndex + 1, totalExercises)} / {totalExercises}
        </span>
      </div>

      {/* Cuerpo */}
      <div className="flex flex-1 flex-col items-center justify-center px-6 overflow-y-auto">
        <AnimatePresence mode="wait">
          {phase === 'done' ? (
            <motion.div
              key="done"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center text-center gap-5"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: [0, 1.2, 1] }}
                transition={{ duration: 0.5 }}
                className="flex h-24 w-24 items-center justify-center rounded-full bg-lime-400/10 border border-lime-400/30"
              >
                <Trophy size={48} className="text-lime-400" />
              </motion.div>
              <div>
                <h2 className="text-3xl font-black text-white">¡Entrenamiento completo!</h2>
                <p className="mt-2 text-slate-400">
                  Completaste {completedCount} de {totalExercises} ejercicios.
                </p>
              </div>
              <button
                type="button"
                onClick={handleConfirmComplete}
                className="mt-2 flex h-12 items-center justify-center gap-2 rounded-xl bg-lime-400 px-8 text-base font-black text-black hover:bg-lime-300 active:scale-[0.98] transition-all"
              >
                <Check size={18} />
                Finalizar rutina
              </button>
            </motion.div>
          ) : phase === 'rest' ? (
            <motion.div
              key="rest"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-6"
            >
              <span className="text-sm font-bold uppercase tracking-[0.3em] text-cyan-500">Descanso</span>

              {/* Timer circular */}
              <div className="relative flex items-center justify-center">
                <svg width={200} height={200} viewBox="0 0 200 200" className="-rotate-90">
                  <circle cx={100} cy={100} r={RADIUS} fill="none" stroke="#1e293b" strokeWidth={12} />
                  <motion.circle
                    cx={100}
                    cy={100}
                    r={RADIUS}
                    fill="none"
                    stroke={isLowTime ? '#fb923c' : '#06b6d4'}
                    strokeWidth={12}
                    strokeLinecap="round"
                    strokeDasharray={CIRCUMFERENCE}
                    initial={{ strokeDashoffset: 0 }}
                    animate={{ strokeDashoffset: CIRCUMFERENCE * (1 - restProgress) }}
                    transition={{ duration: 1, ease: 'linear' }}
                    style={{
                      filter: `drop-shadow(0 0 8px ${isLowTime ? '#fb923c' : '#06b6d4'})`,
                    }}
                  />
                </svg>
                <div className="absolute flex flex-col items-center">
                  <span className={`text-5xl font-black tabular-nums ${isLowTime ? 'text-orange-400' : 'text-white'}`}>
                    {restRemaining}
                  </span>
                  <span className="text-xs text-slate-500">segundos</span>
                </div>
              </div>

              <p className="text-sm text-slate-400">
                Siguiente:{' '}
                <span className="font-semibold text-white">
                  {seriesDone[currentIndex].every(Boolean) && currentIndex < totalExercises - 1
                    ? exercises[currentIndex + 1].name
                    : current.name}
                </span>
              </p>

              <button
                type="button"
                onClick={skipRest}
                className="flex items-center gap-2 rounded-xl border border-slate-700 px-5 py-2.5 text-sm font-bold text-slate-300 hover:bg-slate-800 transition-colors"
              >
                Saltar descanso
                <SkipForward size={15} />
              </button>
            </motion.div>
          ) : (
            <motion.div
              key={`active-${currentIndex}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex w-full max-w-md flex-col items-center text-center gap-5"
            >
              <a
                href={buildGoogleSearchUrl(current.name)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-3xl font-black uppercase tracking-tight text-white hover:text-cyan-400 transition-colors group"
                title={`Buscar tutorial: ${current.name}`}
              >
                {current.name}
                <ExternalLink size={18} className="opacity-40 group-hover:opacity-80 transition-opacity shrink-0" />
              </a>
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <Search size={11} className="shrink-0" />
                Toca el nombre del ejercicio para ver un tutorial
              </p>
              {current.notes && <p className="text-sm italic text-slate-400">&ldquo;{current.notes}&rdquo;</p>}

              <div className="flex items-center gap-2 rounded-full bg-slate-900 border border-slate-800 px-5 py-2">
                <Dumbbell size={15} className="text-lime-400" />
                <span className="text-sm font-bold text-lime-400">
                  {current.sets} × {current.reps} reps
                </span>
              </div>

              {/* Botones de serie */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {seriesDone[currentIndex].map((done, setIdx) => {
                  // La siguiente serie pendiente es la "activa".
                  const firstPending = seriesDone[currentIndex].findIndex((d) => !d);
                  const isNext = !done && setIdx === firstPending;
                  return (
                    <button
                      key={setIdx}
                      type="button"
                      disabled={done || !isNext}
                      onClick={() => completeSeries(setIdx)}
                      className={`flex h-16 w-16 flex-col items-center justify-center rounded-2xl border text-xs font-bold transition-all ${
                        done
                          ? 'border-lime-400/40 bg-lime-400/10 text-lime-400'
                          : isNext
                            ? 'border-cyan-500 bg-cyan-500/10 text-cyan-400 animate-pulse active:scale-95'
                            : 'border-slate-800 bg-slate-900 text-slate-600'
                      }`}
                    >
                      {done ? <Check size={20} /> : <span className="text-lg">{setIdx + 1}</span>}
                      <span className="mt-0.5 text-[10px] uppercase tracking-wide">Serie</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Navegación inferior entre ejercicios */}
      {phase !== 'done' && (
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 px-5 py-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <button
            type="button"
            onClick={() => goToExercise(currentIndex - 1)}
            disabled={currentIndex === 0}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            <ChevronLeft size={16} />
            Anterior
          </button>
          <button
            type="button"
            onClick={() => goToExercise(currentIndex + 1)}
            disabled={currentIndex >= totalExercises - 1}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            Siguiente
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
