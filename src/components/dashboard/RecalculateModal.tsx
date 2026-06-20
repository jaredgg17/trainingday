'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Zap, X, Loader2, AlertCircle } from 'lucide-react';
import { useDialog } from '@/hooks/useDialog';

type Target = 'routine' | 'diet' | 'both';

interface Reason {
  label: string;
  description: string;
  target: Target;
  targetLabel: string;
}

const REASONS: Reason[] = [
  {
    label: 'Me lesioné',
    description: 'Necesito ejercicios alternativos que no agraven mi lesión.',
    target: 'routine',
    targetLabel: 'Rutina',
  },
  {
    label: 'No tengo tiempo',
    description: 'Quiero sesiones más cortas e intensas.',
    target: 'routine',
    targetLabel: 'Rutina',
  },
  {
    label: 'No tengo los ingredientes',
    description: 'Necesito un menú con ingredientes más accesibles.',
    target: 'diet',
    targetLabel: 'Dieta',
  },
  {
    label: 'Cambio completo',
    description: 'Quiero renovar por completo mi rutina y dieta.',
    target: 'both',
    targetLabel: 'Todo',
  },
];

const TARGET_COLOR: Record<Target, string> = {
  routine: 'text-lime-400 bg-lime-400/10 border-lime-400/20',
  diet: 'text-cyan-400 bg-cyan-400/10 border-cyan-400/20',
  both: 'text-orange-400 bg-orange-400/10 border-orange-400/20',
};

export default function RecalculateModal() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState<Reason | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpen() {
    setIsOpen(true);
    setSelectedReason(null);
    setError(null);
  }

  const handleClose = useCallback(() => {
    if (isLoading) return;
    setIsOpen(false);
  }, [isLoading]);

  const dialogRef = useDialog<HTMLDivElement>(isOpen, handleClose);

  async function handleRecalculate() {
    if (!selectedReason || isLoading) return;
    setError(null);
    setIsLoading(true);

    try {
      const res = await fetch('/api/recalculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: selectedReason.label, target: selectedReason.target }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError('La IA está saturada de peso, por favor intenta presionar el botón de nuevo.');
        return;
      }

      setIsOpen(false);
      router.refresh();
    } catch {
      setError('La IA está saturada de peso, por favor intenta presionar el botón de nuevo.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <>
      {/* Floating button */}
      <button
        type="button"
        onClick={handleOpen}
        className="fixed right-5 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2
          rounded-2xl border border-slate-700 bg-slate-900/90 backdrop-blur px-4 py-3 text-sm font-semibold text-white shadow-xl
          hover:border-lime-400/50 hover:text-lime-400 transition-all duration-200
          active:scale-[0.97] select-none touch-manipulation
          md:right-6 md:bottom-6"
      >
        <Zap size={15} className="text-lime-400" />
        Recalcular plan
      </button>

      {/* Modal overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-4"
          onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={handleClose} />

          {/* Panel */}
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="recalc-title"
            className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950 p-6 shadow-2xl space-y-5"
          >
            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 id="recalc-title" className="text-lg font-black text-white">Recalcular plan</h2>
                <p className="text-xs text-slate-400 mt-0.5">¿Por qué necesitas un cambio?</p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={isLoading}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500
                  hover:bg-slate-800 hover:text-white transition-colors disabled:opacity-40"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {/* Reason options */}
            <div className="space-y-2.5">
              {REASONS.map((reason) => {
                const isSelected = selectedReason?.label === reason.label;
                return (
                  <button
                    key={reason.label}
                    type="button"
                    onClick={() => setSelectedReason(reason)}
                    className={`w-full rounded-xl border p-4 text-left transition-all duration-150 ${
                      isSelected
                        ? 'border-lime-400/40 bg-lime-400/5'
                        : 'border-slate-800 bg-slate-900 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <p className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                          {reason.label}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{reason.description}</p>
                      </div>
                      <span className={`shrink-0 rounded-lg border px-2 py-0.5 text-xs font-semibold ${TARGET_COLOR[reason.target]}`}>
                        {reason.targetLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Error */}
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-800/50 bg-red-950/30 px-4 py-3">
                <AlertCircle size={14} className="text-red-400 mt-0.5 shrink-0" />
                <p className="text-xs text-red-400">{error}</p>
              </div>
            )}

            {/* Action button */}
            <button
              type="button"
              onClick={handleRecalculate}
              disabled={!selectedReason || isLoading}
              className="w-full flex h-12 items-center justify-center gap-2 rounded-xl bg-lime-400
                text-sm font-bold text-black hover:bg-lime-300 active:scale-[0.98] transition-all
                disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Generando nuevo plan…
                </>
              ) : (
                <>
                  <Zap size={15} />
                  Generar nuevo plan
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
