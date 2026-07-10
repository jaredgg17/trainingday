'use client';

import { Info, X } from 'lucide-react';
import { useDialog } from '@/hooks/useDialog';
import { XP_RULES, XP_ACTION_LABELS } from '@/lib/league-constants';

interface FairPlayInfoModalProps {
  open: boolean;
  onClose: () => void;
}

// Solo las acciones de XP_RULES son metas directas de la Liga (chest_bonus no
// vive aquí). Mismo orden con el que el objeto se declara.
const XP_ROWS = (Object.keys(XP_RULES) as (keyof typeof XP_RULES)[]).map((type) => ({
  type,
  label: XP_ACTION_LABELS[type],
  xp: XP_RULES[type],
}));

/**
 * Modal de "Reglas de Liga": explica de forma transparente cómo se otorga el XP
 * competitivo, para que el usuario honesto entienda por qué a veces no suma.
 */
export default function FairPlayInfoModal({ open, onClose }: FairPlayInfoModalProps) {
  const dialogRef = useDialog<HTMLDivElement>(open, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fairplay-title"
        className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950 p-6 shadow-2xl space-y-5"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Info size={18} className="text-cyan-400" aria-hidden="true" />
            <h2 id="fairplay-title" className="text-lg font-black text-white">
              Reglas de Liga
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Reglas de juego limpio */}
        <p className="text-sm leading-relaxed text-slate-300">
          El XP de entrenamiento solo se otorga completando tu rutina desde el{' '}
          <span className="font-semibold text-white">Modo Enfoque</span>, dedicando al menos el{' '}
          <span className="font-semibold text-lime-400">60% del tiempo estimado</span> de la sesión.
          El checklist rápido sigue guardando tu racha personal, pero no cuenta para la Liga. Si
          completas varias metas del día en muy poco tiempo, ese XP tampoco se otorga — queremos que
          la competencia sea justa para todos.
        </p>

        {/* Tabla de XP */}
        <div className="rounded-xl border border-slate-800 bg-slate-900 divide-y divide-slate-800">
          {XP_ROWS.map((row) => (
            <div key={row.type} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0 text-sm text-slate-200">{row.label}</span>
              <span className="shrink-0 text-sm font-bold tabular-nums text-lime-400">
                +{row.xp} XP
              </span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-xl bg-lime-400 text-sm font-bold text-slate-950 hover:bg-lime-300 active:scale-[0.98] transition-all"
        >
          Entendido
        </button>
      </div>
    </div>
  );
}
