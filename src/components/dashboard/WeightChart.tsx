'use client';

import { useState, useTransition } from 'react';
import { TrendingUp, Loader2 } from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { logWeight } from '@/app/dashboard/actions';
import type { WeightLogPoint } from '@/types/dashboard';

interface WeightChartProps {
  weightLogs: WeightLogPoint[];
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 shadow-xl">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm font-bold text-cyan-400">{payload[0].value} kg</p>
    </div>
  );
}

export default function WeightChart({ weightLogs: initialLogs }: WeightChartProps) {
  const [logs, setLogs] = useState<WeightLogPoint[]>(initialLogs);
  const [input, setInput] = useState('');
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleLog(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const val = parseFloat(input);
    if (isNaN(val) || val < 20 || val > 300) {
      setError('Ingresa un peso válido (20–300 kg).');
      return;
    }

    const today = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit' });
    setLogs((prev) => {
      const existing = prev.findIndex((p) => p.date === today);
      if (existing >= 0) {
        return prev.map((p, i) => (i === existing ? { ...p, weight: val } : p));
      }
      return [...prev, { date: today, weight: val }].slice(-20);
    });
    setInput('');

    startTransition(() => {
      logWeight(val);
    });
  }

  const latestWeight = logs.length > 0 ? logs[logs.length - 1].weight : null;
  const firstWeight = logs.length > 1 ? logs[0].weight : null;
  const delta = latestWeight !== null && firstWeight !== null ? latestWeight - firstWeight : null;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10">
            <TrendingUp size={16} className="text-cyan-400" />
          </div>
          <h2 className="text-base font-bold text-white">Evolución de Peso</h2>
        </div>
        {latestWeight !== null && (
          <div className="text-right">
            <p className="text-lg font-black text-cyan-400">{latestWeight} kg</p>
            {delta !== null && (
              <p className={`text-xs ${delta <= 0 ? 'text-lime-400' : 'text-orange-400'}`}>
                {delta > 0 ? '+' : ''}{delta.toFixed(1)} kg total
              </p>
            )}
          </div>
        )}
      </div>

      {/* Chart */}
      {logs.length >= 2 ? (
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={logs} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: '#64748b', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                domain={['auto', 'auto']}
              />
              <Tooltip content={<CustomTooltip />} />
              <Line
                type="monotone"
                dataKey="weight"
                stroke="#22d3ee"
                strokeWidth={2}
                dot={{ fill: '#22d3ee', r: 3, strokeWidth: 0 }}
                activeDot={{ fill: '#22d3ee', r: 5, strokeWidth: 0 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex h-44 items-center justify-center rounded-xl bg-slate-800/40">
          <p className="text-sm text-slate-500 text-center px-4">
            {logs.length === 0
              ? 'Registra tu peso para ver la gráfica.'
              : 'Registra al menos 2 datos para ver la línea.'}
          </p>
        </div>
      )}

      {/* Log form */}
      <form onSubmit={handleLog} className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <input
            type="number"
            step="0.1"
            min="20"
            max="300"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ej: 75.4"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm text-white
              placeholder-slate-600 focus:outline-none focus:border-cyan-500 focus:ring-1
              focus:ring-cyan-500/30 transition-colors"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">kg</span>
        </div>
        <button
          type="submit"
          disabled={isPending || !input}
          className="flex h-10 items-center gap-1.5 rounded-xl bg-cyan-500 px-4 text-sm font-bold
            text-slate-950 hover:bg-cyan-400 active:scale-[0.97] transition-all
            disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isPending ? <Loader2 size={14} className="animate-spin" /> : 'Registrar'}
        </button>
      </form>

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
