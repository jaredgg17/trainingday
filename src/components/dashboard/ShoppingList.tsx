'use client';

import { useState, useTransition } from 'react';
import { ShoppingCart, Check } from 'lucide-react';
import { toggleShoppingItem } from '@/app/dashboard/actions';
import type { ShoppingListItem } from '@/types/dashboard';

interface ShoppingListProps {
  items: ShoppingListItem[];
  dietId: string | null;
}

const CATEGORY_ORDER = ['Proteínas', 'Verduras', 'Frutas', 'Granos', 'Lácteos', 'Grasas', 'Otros'];

function groupByCategory(items: ShoppingListItem[]): Record<string, ShoppingListItem[]> {
  return items.reduce<Record<string, ShoppingListItem[]>>((acc, item, idx) => {
    const key = item.category || 'Otros';
    if (!acc[key]) acc[key] = [];
    acc[key].push({ ...item, _idx: idx } as ShoppingListItem & { _idx: number });
    return acc;
  }, {});
}

export default function ShoppingList({ items: initialItems, dietId }: ShoppingListProps) {
  const [items, setItems] = useState<ShoppingListItem[]>(initialItems);
  const [, startTransition] = useTransition();

  const checkedCount = items.filter((i) => i.checked).length;

  function handleToggle(index: number) {
    if (!dietId) return;
    const next = !items[index].checked;
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, checked: next } : item)));
    startTransition(() => {
      toggleShoppingItem(dietId, index, next);
    });
  }

  if (!dietId || items.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
        <ShoppingCart size={32} className="mx-auto text-slate-600 mb-2" />
        <p className="text-sm text-slate-500">No hay lista de compras disponible.</p>
      </div>
    );
  }

  const grouped = groupByCategory(items);
  const orderedKeys = [
    ...CATEGORY_ORDER.filter((k) => grouped[k]),
    ...Object.keys(grouped).filter((k) => !CATEGORY_ORDER.includes(k)),
  ];

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-lime-400/10">
            <ShoppingCart size={16} className="text-lime-400" />
          </div>
          <h2 className="text-base font-bold text-white">Lista de Súper</h2>
        </div>
        <span className="text-xs text-slate-500">
          {checkedCount}/{items.length} comprados
        </span>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 w-full rounded-full bg-slate-800">
        <div
          className="h-1.5 rounded-full bg-lime-400 transition-all duration-300"
          style={{ width: `${items.length > 0 ? (checkedCount / items.length) * 100 : 0}%` }}
        />
      </div>

      {/* Grouped items */}
      <div className="space-y-4">
        {orderedKeys.map((category) => (
          <div key={category}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-500">
              {category}
            </p>
            <ul className="space-y-1.5">
              {(grouped[category] as (ShoppingListItem & { _idx: number })[]).map((item) => (
                <li key={item._idx}>
                  <button
                    type="button"
                    onClick={() => handleToggle(item._idx)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors
                      hover:bg-slate-800/60 active:bg-slate-800"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        item.checked
                          ? 'border-lime-400 bg-lime-400'
                          : 'border-slate-600 bg-transparent'
                      }`}
                    >
                      {item.checked && <Check size={11} className="text-black" strokeWidth={3} />}
                    </span>
                    <span
                      className={`flex-1 text-left text-sm transition-colors ${
                        item.checked ? 'text-slate-500 line-through' : 'text-slate-200'
                      }`}
                    >
                      {item.ingredient}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">{item.quantity}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
