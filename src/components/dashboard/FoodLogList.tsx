'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2, Loader2, Cookie } from 'lucide-react';
import { deleteFoodLog } from '@/app/dashboard/actions';
import type { FoodLog } from '@/types/dashboard';

export default function FoodLogList({ logs }: { logs: FoodLog[] }) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleDelete(id: string) {
    setError(null);
    setDeletingId(id);
    startTransition(async () => {
      const res = await deleteFoodLog(id);
      setDeletingId(null);
      if (!res.success) {
        setError(res.error ?? 'No se pudo borrar el aperitivo.');
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="mb-4 flex items-center gap-2">
        <Cookie size={18} className="text-pink-400" />
        <h3 className="text-lg font-black text-white">Aperitivos de hoy</h3>
        <span className="ml-auto text-xs text-slate-500">{logs.length}</span>
      </div>

      {error && <p className="mb-3 text-sm text-red-400">{error}</p>}

      {logs.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500">
          Aún no registras aperitivos hoy.
        </p>
      ) : (
        <ul className="divide-y divide-slate-800">
          {logs.map((log) => (
            <li key={log.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{log.name}</p>
                <p className="text-xs text-slate-500">
                  {Math.round(log.quantityG)} g · {Math.round(log.calories)} kcal
                </p>
              </div>

              <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                <span className="rounded-md bg-cyan-500/10 px-1.5 py-0.5 text-xs font-bold text-cyan-400">
                  P {Math.round(log.protein_g)}g
                </span>
                <span className="rounded-md bg-lime-400/10 px-1.5 py-0.5 text-xs font-bold text-lime-400">
                  C {Math.round(log.carbs_g)}g
                </span>
                <span className="rounded-md bg-orange-400/10 px-1.5 py-0.5 text-xs font-bold text-orange-400">
                  G {Math.round(log.fat_g)}g
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleDelete(log.id)}
                disabled={deletingId === log.id}
                aria-label={`Borrar ${log.name}`}
                className="shrink-0 rounded-lg border border-slate-800 p-2 text-slate-500
                  transition-colors hover:border-red-500/40 hover:text-red-400 disabled:opacity-50"
              >
                {deletingId === log.id ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Trash2 size={15} />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
