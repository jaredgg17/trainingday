'use client';

import { useState, useTransition, useRef, useEffect } from 'react';
import { CheckCircle2, Circle, Clock, Dumbbell, Flame, Timer, ChevronDown, ChevronUp, ExternalLink, X, BedDouble, Play, TrendingUp } from 'lucide-react';
import { finalizeWorkout, logExerciseWeight, startFocusSession } from '@/app/dashboard/actions';
import { buildGoogleSearchUrl } from '@/lib/exercise-search';
import { XP_RULES } from '@/lib/league-constants';
import WorkoutFocusMode from './WorkoutFocusMode';
import RestDayChallenge from './RestDayChallenge';
import type { WorkoutDay, ExerciseRecommendation, RecoveryStatus } from '@/types/dashboard';

/** PR de peso detectado al finalizar (lo consume el overlay del dashboard). */
export interface PRAchievement {
  exerciseName: string;
  weightKg: number;
  reps: number;
}

interface WorkoutCardProps {
  workout: WorkoutDay | null;
  isCompleted: boolean;
  completedExercises: boolean[];
  todayLabel: string;
  /** Notifica al padre el estado y, si aplica, cuántos ejercicios se completaron. */
  onWorkoutComplete?: (completed: boolean, completedCount?: number) => void;
  /** Notifica al padre un PR de peso roto en esta sesión. */
  onPR?: (pr: PRAchievement) => void;
  recommendations?: ExerciseRecommendation[];
  /** Estado del reto de recuperación (solo relevante en día de descanso). */
  recovery?: RecoveryStatus;
}

const REST_DAY_MESSAGES = [
  'Tu cuerpo agradece el descanso.',
  'La recuperación es parte del entrenamiento.',
  'Descansa hoy, rinde más mañana.',
];

export default function WorkoutCard({ workout, isCompleted, completedExercises, todayLabel, onWorkoutComplete, onPR, recommendations = [], recovery }: WorkoutCardProps) {
  const exerciseCount = workout?.exercises.length ?? 0;

  const [checked, setChecked] = useState<boolean[]>(() => {
    if (completedExercises.length === exerciseCount) return [...completedExercises];
    return Array(exerciseCount).fill(false);
  });

  // Inputs de peso/reps por ejercicio — precargados con la recomendación.
  const [weights, setWeights] = useState<string[]>(() =>
    Array.from({ length: exerciseCount }, (_, i) => {
      const r = recommendations[i];
      return r?.recommendedWeightKg != null ? String(r.recommendedWeightKg) : '';
    })
  );
  const [repsDone, setRepsDone] = useState<string[]>(() =>
    Array.from({ length: exerciseCount }, (_, i) => {
      const r = recommendations[i];
      return r?.recommendedReps ? String(r.recommendedReps) : '';
    })
  );

  const [completed, setCompleted] = useState(isCompleted);
  const [expanded, setExpanded] = useState(true);
  const [showFocus, setShowFocus] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Sesión de Modo Enfoque abierta en el servidor al pulsar "Empezar Entrenamiento".
  // Es el único camino que puede otorgar XP de Liga (ver finalizeWorkout).
  const [focusSessionId, setFocusSessionId] = useState<string | null>(null);

  // Aviso inline tras finalizar: explica por qué (no) sumó XP de Liga, sin tono
  // acusatorio. `tone` decide el color (positivo lime, neutral cyan).
  const [xpToast, setXpToast] = useState<{ text: string; tone: 'positive' | 'neutral' } | null>(null);
  const xpToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (xpToastTimer.current) clearTimeout(xpToastTimer.current); }, []);

  // Modal state for missing exercises reason
  const [showModal, setShowModal] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isRestDay = !workout || workout.exercises.length === 0;
  const allChecked = checked.length > 0 && checked.every(Boolean);
  const anyChecked = checked.some(Boolean);

  useEffect(() => {
    if (showModal) textareaRef.current?.focus();
  }, [showModal]);

  function toggleExercise(index: number) {
    if (completed) return;
    setChecked((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      return next;
    });
  }

  function handleFinalize() {
    if (completed) return;
    if (allChecked) {
      commitFinalize(null);
    } else {
      setShowModal(true);
      setReason('');
      setReasonError(false);
    }
  }

  function handleModalSubmit() {
    if (!reason.trim()) {
      setReasonError(true);
      textareaRef.current?.focus();
      return;
    }
    setShowModal(false);
    commitFinalize(reason.trim());
  }

  // Detecta un PR: peso introducido (en un ejercicio hecho) que supera el de la
  // última sesión. Devuelve el mejor (mayor incremento) o null.
  function detectPR(flags: boolean[]): PRAchievement | null {
    if (!workout) return null;
    let best: (PRAchievement & { delta: number }) | null = null;
    workout.exercises.forEach((ex, i) => {
      const rec = recommendations[i];
      const wStr = (weights[i] ?? '').trim();
      if (!flags[i] || wStr === '' || !rec || rec.lastWeightKg == null) return;
      const w = Number(wStr);
      if (!Number.isFinite(w) || w <= rec.lastWeightKg) return;
      const reps = Number((repsDone[i] ?? '').trim()) || rec.recommendedReps || rec.lastRepsAchieved || 0;
      const delta = w - rec.lastWeightKg;
      if (!best || delta > best.delta) {
        best = { exerciseName: ex.name, weightKg: w, reps, delta };
      }
    });
    if (!best) return null;
    const { exerciseName, weightKg, reps } = best;
    return { exerciseName, weightKg, reps };
  }

  // Guarda los pesos/reps introducidos para la progresión de la próxima sesión.
  function persistWeights(flags: boolean[]): Promise<unknown> {
    if (!workout) return Promise.resolve();
    const tasks = workout.exercises.map((ex, i) => {
      const wStr = (weights[i] ?? '').trim();
      const rStr = (repsDone[i] ?? '').trim();
      const weightKg = wStr === '' ? null : Number(wStr);
      const reps = rStr !== '' ? Number(rStr) : recommendations[i]?.recommendedReps ?? 0;

      // No registres ejercicios sin ningún dato y sin completar.
      const hasWeight = weightKg != null && Number.isFinite(weightKg);
      if (!hasWeight && rStr === '' && !flags[i]) return null;

      return logExerciseWeight({
        exerciseName: ex.name,
        weightKg: hasWeight ? weightKg : null,
        repsAchieved: Number.isFinite(reps) ? Number(reps) : 0,
        setsCompleted: flags[i] ? ex.sets : 0,
      });
    });
    return Promise.all(tasks.filter(Boolean));
  }

  // Abre la sesión de Modo Enfoque en el servidor ANTES de mostrar el overlay,
  // para que el tiempo real de la sesión lo mida el reloj del servidor.
  async function handleStartFocus() {
    if (!workout) return;
    try {
      const { sessionId } = await startFocusSession(workout.duration_minutes);
      setFocusSessionId(sessionId);
    } catch {
      // Si falla, entramos igual al Modo Enfoque: la racha se guarda siempre;
      // solo se pierde la posibilidad de XP de Liga de esta sesión.
      setFocusSessionId(null);
    }
    setShowFocus(true);
  }

  type FinalizeResult = Awaited<ReturnType<typeof finalizeWorkout>>;

  function flashXpToast(text: string, tone: 'positive' | 'neutral', ms: number) {
    setXpToast({ text, tone });
    if (xpToastTimer.current) clearTimeout(xpToastTimer.current);
    xpToastTimer.current = setTimeout(() => setXpToast(null), ms);
  }

  // Traduce el resultado de finalizeWorkout a un aviso claro (o ninguno).
  function showXpResult(result: FinalizeResult) {
    if (result.leagueXpAwarded) {
      flashXpToast(`+${XP_RULES.workout} XP de Liga`, 'positive', 2600);
      return;
    }
    if (result.reason === 'too_short') {
      flashXpToast(
        'Tu entrenamiento se guardó para tu racha, pero no sumó XP de Liga: la sesión fue más corta de lo esperado.',
        'neutral',
        6000
      );
    } else if (result.reason === 'too_fast') {
      flashXpToast(
        'Tu progreso de hoy se guardó, pero no sumó XP de Liga por hacerse muy rápido. Dale su tiempo a cada meta para que cuente.',
        'neutral',
        6000
      );
    }
    // 'no_focus_mode' (o sin razón): no mostramos nada — el usuario del checklist
    // rápido no esperaba XP de Liga, evitamos ruido.
  }

  function commitFinalize(missingReason: string | null) {
    setCompleted(true);
    onWorkoutComplete?.(true, checked.filter(Boolean).length);
    const pr = detectPR(checked);
    if (pr) onPR?.(pr);
    startTransition(async () => {
      // Checklist rápido: SIN focusSessionId → nunca otorga XP de Liga (por diseño).
      const [result] = await Promise.all([
        finalizeWorkout(checked, missingReason),
        persistWeights(checked),
      ]);
      showXpResult(result);
    });
  }

  function handleFocusComplete(completedExercises: boolean[]) {
    setShowFocus(false);
    setChecked(completedExercises);
    setCompleted(true);
    onWorkoutComplete?.(true, completedExercises.filter(Boolean).length);
    const pr = detectPR(completedExercises);
    if (pr) onPR?.(pr);
    const allDone = completedExercises.every(Boolean);
    // Consume la sesión una sola vez: límpiala del estado antes de finalizar.
    const sessionId = focusSessionId;
    setFocusSessionId(null);
    startTransition(async () => {
      const [result] = await Promise.all([
        finalizeWorkout(
          completedExercises,
          allDone ? null : 'Entrenamiento finalizado en Modo Enfoque',
          sessionId
        ),
        persistWeights(completedExercises),
      ]);
      showXpResult(result);
    });
  }

  return (
    <>
      <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 p-5">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-bold tracking-widest text-lime-400 uppercase">
                {todayLabel}
              </span>
              {completed && (
                <span className="flex items-center gap-1 rounded-full bg-lime-400/10 px-2 py-0.5 text-xs font-semibold text-lime-400">
                  <CheckCircle2 size={11} />
                  Completado
                </span>
              )}
            </div>
            <h3 className="text-xl font-black text-white truncate">
              {workout?.name ?? 'Día de Descanso'}
            </h3>
            {workout && (
              <p className="text-sm text-slate-400 mt-0.5">{workout.focus}</p>
            )}
          </div>

          {workout && workout.exercises.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="shrink-0 flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-400 hover:text-white transition-colors"
            >
              {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          )}
        </div>

        {/* Stats bar */}
        {workout && !isRestDay && (
          <div className="flex items-center gap-4 border-t border-b border-slate-800 px-5 py-3">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs">
              <Timer size={13} className="text-cyan-500" />
              <span>{workout.duration_minutes} min</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400 text-xs">
              <Dumbbell size={13} className="text-lime-400" />
              <span>
                {checked.filter(Boolean).length}/{workout.exercises.length} ejercicios
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400 text-xs">
              <Flame size={13} className="text-orange-400" />
              <span>{workout.focus}</span>
            </div>
          </div>
        )}

        {/* Rest day */}
        {isRestDay && (
          <div className="px-5 pb-5 space-y-3">
            <div className="rounded-xl border border-zinc-700/40 bg-slate-800/50 p-4 text-center">
              <p className="text-slate-400 text-sm">
                {REST_DAY_MESSAGES[new Date().getDay() % REST_DAY_MESSAGES.length]}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-600/30 bg-zinc-800/40 py-3">
              <BedDouble size={15} className="text-zinc-400 shrink-0" />
              <span className="text-sm font-bold text-zinc-300">Descanso Total</span>
              <CheckCircle2 size={14} className="text-zinc-400 shrink-0" />
            </div>
            <p className="text-center text-xs text-zinc-600">
              Meta de Recuperación Cumplida — el anillo cuenta este día como completado
            </p>

            {/* Reto de Recuperación Activa: cierra el hueco de XP del día de descanso */}
            {recovery && <RestDayChallenge recovery={recovery} />}
          </div>
        )}

        {/* Exercise list with individual checkboxes */}
        {workout && !isRestDay && expanded && (
          <div className="divide-y divide-slate-800">
            {workout.exercises.map((ex, i) => (
              <div
                key={i}
                className={`px-5 py-3.5 transition-colors ${checked[i] ? 'bg-lime-400/5' : ''}`}
              >
                {/* Chip de recomendación de carga (solo si hay historial) */}
                {(() => {
                  const rec = recommendations[i];
                  if (!rec || (rec.lastWeightKg == null && rec.lastRepsAchieved === 0)) return null;
                  return (
                    <div className="mb-2 ml-8">
                      {rec.isProgressionWeek ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-400/10 px-2 py-0.5 text-[11px] font-bold text-orange-400">
                          <TrendingUp size={11} />
                          {rec.recommendedWeightKg != null
                            ? '+2.5 kg recomendado esta sesión'
                            : '+1 rep recomendado esta sesión'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-400">
                          <CheckCircle2 size={11} />
                          {rec.recommendedWeightKg != null
                            ? `Mantén ${rec.recommendedWeightKg} kg`
                            : `Mantén ${rec.recommendedReps} reps`}
                        </span>
                      )}
                    </div>
                  );
                })()}

                <div className="flex items-start gap-3">
                  {/* Individual checkbox */}
                  <button
                    type="button"
                    onClick={() => toggleExercise(i)}
                    disabled={completed}
                    aria-label={checked[i] ? 'Desmarcar ejercicio' : 'Marcar ejercicio como completado'}
                    className={`shrink-0 mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border transition-all ${
                      checked[i]
                        ? 'border-lime-400 bg-lime-400/10 text-lime-400'
                        : 'border-slate-600 text-transparent hover:border-slate-400'
                    } disabled:cursor-default`}
                  >
                    {checked[i] ? <CheckCircle2 size={13} /> : <Circle size={13} className="text-slate-600" />}
                  </button>

                  {/* Number badge */}
                  <span className={`shrink-0 flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
                    checked[i] ? 'bg-lime-400/10 text-lime-400' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {i + 1}
                  </span>

                  <div className="flex-1 min-w-0">
                    {/* Clickable exercise name → Google search */}
                    <a
                      href={buildGoogleSearchUrl(ex.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 text-sm font-semibold transition-colors group ${
                        checked[i]
                          ? 'text-slate-500 line-through'
                          : 'text-white hover:text-cyan-400'
                      }`}
                      title={`Buscar tutorial: ${ex.name}`}
                    >
                      {ex.name}
                      {!checked[i] && (
                        <ExternalLink size={11} className="opacity-0 group-hover:opacity-60 transition-opacity shrink-0" />
                      )}
                    </a>
                    {ex.notes && (
                      <p className={`text-xs mt-0.5 ${checked[i] ? 'text-slate-600' : 'text-slate-500'}`}>
                        {ex.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`rounded-md px-2 py-1 text-xs font-bold transition-colors ${
                      checked[i] ? 'bg-lime-400/10 text-lime-400' : 'bg-slate-800 text-lime-400'
                    }`}>
                      {ex.sets}×{ex.reps}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <Clock size={11} />
                      {ex.rest_seconds}s
                    </span>
                  </div>
                </div>

                {/* Registro de peso/reps de la sesión (progresión de cargas) */}
                <div className="mt-3 ml-8 rounded-xl border border-slate-800 bg-slate-800/40 px-3 py-2.5">
                  {(() => {
                    const rec = recommendations[i];
                    if (!rec || (rec.lastWeightKg == null && rec.lastRepsAchieved === 0)) return null;
                    return (
                      <p className="mb-2 text-[11px] text-slate-500">
                        Última sesión:{' '}
                        {rec.lastWeightKg != null ? `${rec.lastWeightKg} kg` : 'peso corporal'} × {rec.lastRepsAchieved} reps
                      </p>
                    );
                  })()}
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={weights[i] ?? ''}
                        onChange={(e) =>
                          setWeights((prev) => {
                            const n = [...prev];
                            n[i] = e.target.value;
                            return n;
                          })
                        }
                        disabled={completed}
                        placeholder="–"
                        aria-label={`Peso para ${ex.name}`}
                        className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-white outline-none focus:border-cyan-500 disabled:opacity-60"
                      />
                      <span className="text-xs text-slate-500">kg</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={repsDone[i] ?? ''}
                        onChange={(e) =>
                          setRepsDone((prev) => {
                            const n = [...prev];
                            n[i] = e.target.value;
                            return n;
                          })
                        }
                        disabled={completed}
                        placeholder="–"
                        aria-label={`Reps logradas en ${ex.name}`}
                        className="w-14 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-white outline-none focus:border-cyan-500 disabled:opacity-60"
                      />
                      <span className="text-xs text-slate-500">reps</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Progress bar for partial completion */}
        {!isRestDay && !completed && anyChecked && (
          <div className="px-5 pt-3">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
              <span>Progreso</span>
              <span className="text-lime-400 font-semibold">
                {checked.filter(Boolean).length} / {checked.length}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-lime-400 transition-all duration-500"
                style={{ width: `${(checked.filter(Boolean).length / checked.length) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* CTA — Finalizar Rutina */}
        {!isRestDay && (
          <div className="p-4 border-t border-slate-800 mt-3 space-y-3">
            {xpToast && (
              <p
                role="status"
                className={`rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold ${
                  xpToast.tone === 'positive' ? 'text-lime-400' : 'text-cyan-400'
                }`}
              >
                {xpToast.text}
              </p>
            )}
            {!completed && workout && (
              <button
                type="button"
                onClick={handleStartFocus}
                className="w-full flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-lime-400 text-sm font-black text-black hover:brightness-110 active:scale-[0.98] transition-all duration-200"
              >
                <Play size={16} className="fill-black" />
                Empezar Entrenamiento
              </button>
            )}
            <button
              type="button"
              onClick={handleFinalize}
              disabled={completed || isPending}
              className={`
                w-full flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all duration-200
                ${completed
                  ? 'bg-lime-400/10 text-lime-400 border border-lime-400/30 cursor-default'
                  : allChecked
                  ? 'bg-lime-400 text-black hover:bg-lime-300 active:scale-[0.98]'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 active:scale-[0.98] border border-slate-700'
                }
                disabled:opacity-60
              `}
            >
              {completed ? (
                <>
                  <CheckCircle2 size={16} />
                  Rutina finalizada
                </>
              ) : isPending ? (
                'Guardando...'
              ) : (
                <>
                  <Dumbbell size={16} />
                  Finalizar Rutina de Hoy
                </>
              )}
            </button>

            {!completed && !allChecked && checked.length > 0 && (
              <p className="text-center text-xs text-slate-600 mt-2">
                Puedes finalizar aunque no hayas completado todos los ejercicios
              </p>
            )}
          </div>
        )}
      </div>

      {/* Modo Enfoque: overlay de entrenamiento activo */}
      {showFocus && workout && !isRestDay && (
        <WorkoutFocusMode
          workout={workout}
          onClose={() => setShowFocus(false)}
          onComplete={handleFocusComplete}
        />
      )}

      {/* Modal: razón de ejercicios incompletos */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            {/* Modal header */}
            <div className="flex items-start justify-between p-5 border-b border-slate-800">
              <div>
                <h2 className="text-lg font-black text-white">Rutina incompleta</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  {checked.filter(Boolean).length} de {checked.length} ejercicios completados
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="shrink-0 flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-400 hover:text-white transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal body */}
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-300">
                ¿Por qué razón no pudiste terminar todos tus ejercicios hoy?
              </p>
              <p className="text-xs text-slate-500">
                Ej. falta de tiempo, cansancio, lesión, equipo no disponible…
              </p>
              <textarea
                ref={textareaRef}
                value={reason}
                onChange={(e) => { setReason(e.target.value); setReasonError(false); }}
                placeholder="Escribe aquí tu motivo..."
                rows={3}
                className={`w-full resize-none rounded-xl border px-4 py-3 text-sm text-white placeholder-slate-600 bg-slate-800 outline-none transition-colors focus:border-cyan-500 ${
                  reasonError ? 'border-red-500' : 'border-slate-700'
                }`}
              />
              {reasonError && (
                <p className="text-xs text-red-400">Por favor escribe un motivo antes de continuar.</p>
              )}
            </div>

            {/* Modal actions */}
            <div className="flex gap-3 p-5 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="flex-1 h-10 rounded-xl border border-slate-700 text-sm font-semibold text-slate-400 hover:text-white hover:border-slate-600 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleModalSubmit}
                className="flex-1 h-10 rounded-xl bg-lime-400 text-sm font-bold text-black hover:bg-lime-300 transition-colors active:scale-[0.98]"
              >
                Guardar y finalizar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
