'use client';

import { useState } from 'react';
import { ShoppingCart, Check, Sparkles } from 'lucide-react';
import type { ShoppingListItem } from '@/types/dashboard';

// ─── Category mapping ─────────────────────────────────────────────────────────

const MACRO_GROUPS: {
  label: string;
  emoji: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  keys: Set<string>;
}[] = [
  {
    label: 'Proteínas y Carnes',
    emoji: '🥩',
    accentText: 'text-rose-400',
    accentBg: 'bg-rose-400/10',
    accentBorder: 'border-rose-400/20',
    keys: new Set(['Proteínas']),
  },
  {
    label: 'Verduras y Frutas',
    emoji: '🥦',
    accentText: 'text-emerald-400',
    accentBg: 'bg-emerald-400/10',
    accentBorder: 'border-emerald-400/20',
    keys: new Set(['Verduras', 'Frutas']),
  },
  {
    label: 'Carbohidratos y Granos',
    emoji: '🍚',
    accentText: 'text-amber-400',
    accentBg: 'bg-amber-400/10',
    accentBorder: 'border-amber-400/20',
    keys: new Set(['Granos']),
  },
  {
    label: 'Grasas, Lácteos y Otros',
    emoji: '🥑',
    accentText: 'text-cyan-400',
    accentBg: 'bg-cyan-400/10',
    accentBorder: 'border-cyan-400/20',
    keys: new Set(['Grasas', 'Lácteos', 'Otros']),
  },
];

function findGroup(category: string) {
  return MACRO_GROUPS.find((g) => g.keys.has(category)) ?? MACRO_GROUPS[3];
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface GroceryListProps {
  shoppingList: ShoppingListItem[];
  /** Compact mode — used inside modals */
  compact?: boolean;
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function GroceryList({ shoppingList, compact = false }: GroceryListProps) {
  // Local-only checkbox state (no DB persistence in this component)
  const [checked, setChecked] = useState<boolean[]>(() =>
    shoppingList.map((item) => item.checked)
  );

  function toggle(idx: number) {
    setChecked((prev) => {
      const next = [...prev];
      next[idx] = !next[idx];
      return next;
    });
  }

  const checkedCount = checked.filter(Boolean).length;
  const total = shoppingList.length;
  const pct = total > 0 ? (checkedCount / total) * 100 : 0;

  if (total === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <ShoppingCart size={28} className="mx-auto text-slate-700 mb-3" />
        <p className="text-sm text-slate-500">No hay lista de compras disponible.</p>
      </div>
    );
  }

  // Group items into macro-groups preserving original index for toggle
  const grouped: {
    group: typeof MACRO_GROUPS[number];
    items: { item: ShoppingListItem; originalIdx: number }[];
  }[] = MACRO_GROUPS.map((group) => ({
    group,
    items: shoppingList
      .map((item, i) => ({ item, originalIdx: i }))
      .filter(({ item }) => findGroup(item.category) === group),
  })).filter(({ items }) => items.length > 0);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-800">
        {!compact && (
          <div className="flex items-center gap-2 mb-1">
            <Sparkles size={13} className="text-cyan-400" />
            <p className="text-xs font-bold tracking-widest text-cyan-400 uppercase">
              Lista del Súper Inteligente
            </p>
          </div>
        )}
        <div className="flex items-center justify-between">
          <h3 className={`font-black text-white ${compact ? 'text-base' : 'text-lg'}`}>
            <ShoppingCart size={compact ? 15 : 17} className="inline mr-2 text-slate-400" />
            Lista de Compras
          </h3>
          <span className="text-sm font-bold text-slate-400">
            <span className="text-white">{checkedCount}</span>
            <span className="text-slate-600">/{total}</span>
          </span>
        </div>

        {/* Progress bar */}
        <div className="mt-3 h-1.5 w-full rounded-full bg-slate-800">
          <div
            className="h-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-1 text-right text-xs text-slate-600">
          {Math.round(pct)}% comprado
        </p>
      </div>

      {/* Grouped items */}
      <div className="divide-y divide-slate-800/60">
        {grouped.map(({ group, items }) => (
          <div key={group.label} className="px-5 py-4">
            {/* Group header */}
            <div className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 mb-3 ${group.accentBg} ${group.accentBorder}`}>
              <span className="text-base leading-none">{group.emoji}</span>
              <span className={`text-xs font-black uppercase tracking-wider ${group.accentText}`}>
                {group.label}
              </span>
              <span className={`text-xs font-bold ${group.accentText} opacity-60`}>
                ({items.filter(({ originalIdx }) => checked[originalIdx]).length}/{items.length})
              </span>
            </div>

            {/* Items */}
            <ul className="space-y-1">
              {items.map(({ item, originalIdx }) => {
                const isChecked = checked[originalIdx];
                return (
                  <li key={originalIdx}>
                    <button
                      type="button"
                      onClick={() => toggle(originalIdx)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-800/50 active:bg-slate-800"
                    >
                      {/* Checkbox */}
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all ${
                          isChecked
                            ? 'border-emerald-500 bg-emerald-500'
                            : 'border-slate-600 bg-transparent'
                        }`}
                      >
                        {isChecked && (
                          <Check size={11} className="text-black" strokeWidth={3} />
                        )}
                      </span>

                      {/* Name */}
                      <span
                        className={`flex-1 text-left text-sm transition-colors ${
                          isChecked ? 'text-slate-600 line-through' : 'text-slate-200'
                        }`}
                      >
                        {item.ingredient}
                      </span>

                      {/* Quantity */}
                      <span className={`shrink-0 text-xs font-semibold ${isChecked ? 'text-slate-700' : 'text-slate-400'}`}>
                        {item.quantity}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {/* Footer tip */}
      {!compact && checkedCount < total && (
        <div className="px-5 py-3 border-t border-slate-800 text-center">
          <p className="text-xs text-slate-600">
            Toca cada ingrediente para marcarlo como comprado
          </p>
        </div>
      )}
      {!compact && checkedCount === total && total > 0 && (
        <div className="px-5 py-3 border-t border-slate-800 text-center">
          <p className="text-xs font-semibold text-emerald-400">
            ✓ ¡Lista completa! Todo listo para cocinar esta semana.
          </p>
        </div>
      )}
    </div>
  );
}
