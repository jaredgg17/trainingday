'use client';

import { useState } from 'react';
import {
  Brain, Calendar, Archive, ChevronDown, ChevronUp,
  CheckCircle2, Eye, X, Loader2,
} from 'lucide-react';
import { fetchPlanDetail } from '@/app/dashboard/actions';
import WeeklyCalendar from './WeeklyCalendar';
import GroceryList from './GroceryList';
import type { PlanHistoryItem, PlanDetail, ShoppingListItem } from '@/types/dashboard';

// ─── Shared helpers ───────────────────────────────────────────────────────────

function formatWeekLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00`);
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
}

// ─── Justificación card ───────────────────────────────────────────────────────

function JustificacionCard({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const paragraphs = text.split(/\n+/).filter(Boolean);
  const preview = paragraphs.slice(0, 2);
  const rest = paragraphs.slice(2);

  return (
    <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-cyan-500/15">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15">
          <Brain size={18} className="text-cyan-400" />
        </div>
        <div>
          <p className="text-xs font-bold tracking-widest text-cyan-400 uppercase">
            Análisis de tu Plan
          </p>
          <h3 className="text-base font-black text-white mt-0.5">
            Justificación de Progresión
          </h3>
        </div>
      </div>
      <div className="px-5 py-4 space-y-3">
        {preview.map((p, i) => (
          <p key={i} className="text-sm text-slate-300 leading-relaxed">{p}</p>
        ))}
        {expanded && rest.map((p, i) => (
          <p key={i} className="text-sm text-slate-300 leading-relaxed">{p}</p>
        ))}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors"
          >
            {expanded ? <><ChevronUp size={14} /> Mostrar menos</> : <><ChevronDown size={14} /> Leer justificación completa</>}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Plan detail modal ────────────────────────────────────────────────────────

interface PlanModalProps {
  plan: PlanHistoryItem;
  onClose: () => void;
  /** Pre-loaded data for the current active plan — avoids a server round-trip */
  prefetchedDetail?: {
    routineData: Record<string, unknown>;
    dietData: Record<string, unknown>;
    shoppingList: ShoppingListItem[];
  } | null;
}

function PlanModal({ plan, onClose, prefetchedDetail }: PlanModalProps) {
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [loading, setLoading] = useState(!plan.isActive || !prefetchedDetail);
  const [error, setError] = useState(false);

  // Load on mount
  useState(() => {
    if (plan.isActive && prefetchedDetail) {
      // Use already-loaded data for the active plan
      setDetail({
        routineData: prefetchedDetail.routineData as PlanDetail['routineData'],
        dietData: prefetchedDetail.dietData as unknown as PlanDetail['dietData'],
        shoppingList: prefetchedDetail.shoppingList,
        justificacionProgreso: plan.justificacionProgreso,
        weekStartDate: plan.weekStartDate,
      });
      setLoading(false);
      return;
    }

    // Lazy-load archived plan
    fetchPlanDetail(plan.id).then((d) => {
      if (d) setDetail(d);
      else setError(true);
      setLoading(false);
    });
  });

  const weekLabel = `Semana del ${formatWeekLabel(plan.weekStartDate)}`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal panel */}
      <div className="relative z-10 flex min-h-screen items-start justify-center p-4 py-8">
        <div className="w-full max-w-4xl rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden">

          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800 bg-slate-950/95 backdrop-blur-sm">
            <div>
              <p className="text-xs font-bold tracking-widest text-slate-500 uppercase">
                {plan.isActive ? 'Plan Actual' : 'Plan Archivado'}
              </p>
              <h2 className="text-lg font-black text-white mt-0.5">{weekLabel}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-400 hover:text-white transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-8">
            {loading && (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <Loader2 size={32} className="text-cyan-400 animate-spin" />
                <p className="text-sm text-slate-400">Cargando plan histórico…</p>
              </div>
            )}

            {!loading && error && (
              <div className="rounded-2xl border border-red-800/40 bg-red-950/20 p-8 text-center">
                <p className="text-sm text-red-400">
                  No se pudo cargar el detalle de este plan. Intenta de nuevo.
                </p>
              </div>
            )}

            {!loading && detail && (
              <>
                {/* Justificación */}
                {detail.justificacionProgreso && (
                  <JustificacionCard text={detail.justificacionProgreso} />
                )}

                {/* Weekly calendar */}
                <div>
                  <p className="text-xs font-bold tracking-widest text-lime-400 uppercase mb-3">
                    Rutina y Nutrición
                  </p>
                  <WeeklyCalendar
                    routineData={detail.routineData as Record<string, unknown>}
                    dietData={detail.dietData as unknown as Record<string, unknown>}
                    todayKey=""
                    weekLabel={weekLabel}
                    compact
                  />
                </div>

                {/* Grocery list */}
                {detail.shoppingList.length > 0 && (
                  <div>
                    <p className="text-xs font-bold tracking-widest text-cyan-400 uppercase mb-3">
                      Lista de Compras de esa Semana
                    </p>
                    <GroceryList shoppingList={detail.shoppingList} compact />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── History row ──────────────────────────────────────────────────────────────

function HistoryRow({
  plan,
  index,
  onView,
}: {
  plan: PlanHistoryItem;
  index: number;
  onView: () => void;
}) {
  const weekLabel = formatWeekLabel(plan.weekStartDate);
  const endLabel = plan.weekEndDate ? formatWeekLabel(plan.weekEndDate) : 'Presente';

  return (
    <div
      className={`flex items-start gap-4 rounded-xl border p-4 transition-colors ${
        plan.isActive
          ? 'border-lime-400/30 bg-lime-400/5'
          : 'border-slate-800 bg-slate-900/50'
      }`}
    >
      {/* Index */}
      <div
        className={`shrink-0 flex h-8 w-8 items-center justify-center rounded-lg text-xs font-black ${
          plan.isActive ? 'bg-lime-400/15 text-lime-400' : 'bg-slate-800 text-slate-500'
        }`}
      >
        {index + 1}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          {plan.isActive ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-lime-400/15 px-2 py-0.5 text-xs font-bold text-lime-400">
              <CheckCircle2 size={10} /> Plan Actual
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-500">
              <Archive size={10} /> Archivado
            </span>
          )}
        </div>
        <p className="text-sm font-semibold text-white mt-1 flex items-center gap-1.5">
          <Calendar size={13} className="text-slate-500 shrink-0" />
          Semana del {weekLabel}
        </p>
        <p className="text-xs text-slate-500 mt-0.5">
          {plan.isActive
            ? `Activo desde el ${weekLabel}`
            : `${weekLabel} → ${endLabel}`}
        </p>
      </div>

      {/* View button */}
      <button
        type="button"
        onClick={onView}
        className={`shrink-0 flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
          plan.isActive
            ? 'border-lime-400/30 text-lime-400 hover:bg-lime-400/10'
            : 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-white'
        }`}
      >
        <Eye size={13} />
        Ver plan
      </button>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface PlanHistoryProps {
  planHistory: PlanHistoryItem[];
  justificacionProgreso: string | null;
  currentRoutineData: Record<string, unknown> | null;
  currentDietData: Record<string, unknown> | null;
  currentShoppingList: ShoppingListItem[];
  todayKey: string;
}

export default function PlanHistory({
  planHistory,
  justificacionProgreso,
  currentRoutineData,
  currentDietData,
  currentShoppingList,
  todayKey,
}: PlanHistoryProps) {
  const [modalPlan, setModalPlan] = useState<PlanHistoryItem | null>(null);

  const activePlan = planHistory.find((p) => p.isActive);
  const archivedPlans = planHistory.filter((p) => !p.isActive);

  const prefetchedForActive =
    currentRoutineData && currentDietData
      ? {
          routineData: currentRoutineData,
          dietData: currentDietData,
          shoppingList: currentShoppingList,
        }
      : null;

  return (
    <>
      <div className="space-y-5">
        {/* Justificación del plan actual */}
        {justificacionProgreso ? (
          <JustificacionCard text={justificacionProgreso} />
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 px-5 py-6 text-center">
            <Brain size={28} className="text-slate-700 mx-auto mb-3" />
            <p className="text-sm text-slate-500">
              La justificación de progresión aparecerá cuando generes un nuevo plan.
            </p>
          </div>
        )}

        {/* Plan list */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-800">
            <Archive size={16} className="text-slate-400" />
            <h3 className="text-base font-black text-white">
              Historial de Planes Semanales
            </h3>
            <span className="ml-auto rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-slate-400">
              {planHistory.length}
            </span>
          </div>

          <div className="p-4 space-y-3">
            {planHistory.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">
                Aún no tienes planes registrados.
              </p>
            ) : (
              <>
                {activePlan && (
                  <HistoryRow
                    plan={activePlan}
                    index={0}
                    onView={() => setModalPlan(activePlan)}
                  />
                )}

                {archivedPlans.length > 0 && (
                  <>
                    <p className="text-xs font-bold tracking-widest text-slate-600 uppercase pt-2 pb-1">
                      Planes anteriores
                    </p>
                    {archivedPlans.map((plan, i) => (
                      <HistoryRow
                        key={plan.id}
                        plan={plan}
                        index={i + (activePlan ? 1 : 0)}
                        onView={() => setModalPlan(plan)}
                      />
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Modal */}
      {modalPlan && (
        <PlanModal
          plan={modalPlan}
          onClose={() => setModalPlan(null)}
          prefetchedDetail={modalPlan.isActive ? prefetchedForActive : undefined}
        />
      )}
    </>
  );
}
