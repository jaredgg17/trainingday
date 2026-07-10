'use client';

import SelectableCard from './SelectableCard';
import { OnboardingFormData } from '@/app/onboarding/page';
import { TrendingDown, Flame, Shield, Timer, AlertTriangle, Clock } from 'lucide-react';

interface StepGoalsProps {
  data: OnboardingFormData;
  onChange: (data: Partial<OnboardingFormData>) => void;
}

const goalOptions = [
  { value: 'lose_weight', icon: <TrendingDown size={22} />, label: 'Perder grasa', description: 'Déficit calórico controlado' },
  { value: 'gain_muscle', icon: <Flame size={22} />, label: 'Ganar músculo', description: 'Superávit y fuerza' },
  { value: 'maintain', icon: <Shield size={22} />, label: 'Mantenerme', description: 'Balance y hábitos' },
  { value: 'endurance', icon: <Timer size={22} />, label: 'Resistencia', description: 'Cardio y rendimiento' },
] as const;

const weeklyGoalOptions = [
  { value: '0.25', label: 'Ritmo suave' },
  { value: '0.50', label: 'Recomendado' },
  { value: '0.75', label: 'Agresivo' },
  { value: '1.00', label: 'Máximo' },
] as const;

/** Semanas y meses estimados para perder `kg` a `weekly` kg/semana. */
function estimate(kg: number, weekly: number): { weeks: number; months: number } | null {
  if (!Number.isFinite(kg) || !Number.isFinite(weekly) || kg <= 0 || weekly <= 0) return null;
  const weeks = Math.ceil(kg / weekly);
  const months = Math.max(1, Math.round(weeks / 4.345));
  return { weeks, months };
}

export default function StepGoals({ data, onChange }: StepGoalsProps) {
  const isLoseWeight = data.mainGoal === 'lose_weight';
  const est = isLoseWeight
    ? estimate(parseFloat(data.targetWeightLoss), parseFloat(data.weeklyWeightGoalKg))
    : null;

  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-2xl font-black text-white mb-1">Tus objetivos</h2>
        <p className="text-slate-400 text-sm">La IA personalizará tu plan según tu meta.</p>
      </div>

      {/* Meta principal */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Meta principal</label>
        <div className="grid grid-cols-2 gap-3">
          {goalOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.mainGoal === opt.value}
              onClick={() => onChange({ mainGoal: opt.value, targetWeightLoss: '', weeklyWeightGoalKg: '' })}
              icon={opt.icon}
              label={opt.label}
              description={opt.description}
            />
          ))}
        </div>
      </div>

      {/* Bloque condicional: solo si la meta es perder grasa */}
      {isLoseWeight && (
        <>
          {/* Kilos a perder */}
          <div className="space-y-2">
            <label htmlFor="target-weight-loss" className="block text-sm font-semibold text-slate-300">
              ¿Cuántos kilos deseas perder?
            </label>
            <div className="relative">
              <input
                id="target-weight-loss"
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={data.targetWeightLoss}
                onChange={(e) => onChange({ targetWeightLoss: e.target.value })}
                placeholder="Ej: 10"
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 pr-10 text-white
                  placeholder-slate-600 focus:outline-none focus:border-lime-400 focus:ring-1
                  focus:ring-lime-400/30 transition-colors"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-slate-500">kg</span>
            </div>
          </div>

          {/* Ritmo semanal */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-300">Meta semanal de pérdida</label>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {weeklyGoalOptions.map((opt) => (
                <SelectableCard
                  key={opt.value}
                  selected={data.weeklyWeightGoalKg === opt.value}
                  onClick={() => onChange({ weeklyWeightGoalKg: opt.value })}
                  icon={<span className="text-base font-black">{opt.value}</span>}
                  label={`${opt.value} kg/sem`}
                  description={opt.label}
                  className="py-3"
                />
              ))}
            </div>

            {/* Cálculo de tiempo estimado en vivo */}
            {est && (
              <div className="flex items-start gap-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-4 py-3">
                <Clock size={15} className="mt-0.5 shrink-0 text-cyan-400" />
                <p className="text-sm text-slate-300">
                  Con tu meta de perder {data.targetWeightLoss} kg a {data.weeklyWeightGoalKg} kg/semana:{' '}
                  <span className="font-bold text-white">
                    ~{est.weeks} semanas ({est.months} {est.months === 1 ? 'mes' : 'meses'})
                  </span>
                </p>
              </div>
            )}

            {/* Advertencia para ritmos agresivos */}
            {data.weeklyWeightGoalKg === '1.00' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-400" />
                <p className="text-sm text-amber-200/90">
                  Perder más de 0.75 kg/semana puede comprometer tu masa muscular. Solo recomendado por
                  períodos cortos.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
