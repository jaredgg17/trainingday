'use client';

import { motion } from 'framer-motion';
import SelectableCard from './SelectableCard';
import { OnboardingFormData } from '@/app/onboarding/page';
import { TrendingDown, Flame, Shield, Timer } from 'lucide-react';

interface StepGoalsProps {
  data: OnboardingFormData;
  onChange: (data: Partial<OnboardingFormData>) => void;
}

const goalOptions = [
  {
    value: 'lose_weight',
    icon: <TrendingDown size={22} />,
    label: 'Perder grasa',
    description: 'Déficit calórico controlado',
  },
  {
    value: 'gain_muscle',
    icon: <Flame size={22} />,
    label: 'Ganar músculo',
    description: 'Superávit y entrenamiento de fuerza',
  },
  {
    value: 'maintain',
    icon: <Shield size={22} />,
    label: 'Mantenerme',
    description: 'Balance y hábitos saludables',
  },
  {
    value: 'endurance',
    icon: <Timer size={22} />,
    label: 'Resistencia',
    description: 'Cardio y rendimiento atlético',
  },
] as const;

const dietaryOptions = [
  'Ninguna',
  'Vegano',
  'Vegetariano',
  'Keto',
  'Sin gluten',
  'Paleo',
  'Sin lactosa',
  'Otro',
];

export default function StepGoals({ data, onChange }: StepGoalsProps) {
  const isOtroSelected = data.dietaryPreferences.includes('Otro');

  function toggleDietaryPreference(option: string) {
    if (option === 'Ninguna') {
      onChange({ dietaryPreferences: [], dietaryCustom: '' });
      return;
    }
    const current = data.dietaryPreferences.filter((p) => p !== 'Ninguna');
    const isRemoving = current.includes(option);
    const updated = isRemoving
      ? current.filter((p) => p !== option)
      : [...current, option];

    if (option === 'Otro' && isRemoving) {
      onChange({ dietaryPreferences: updated, dietaryCustom: '' });
    } else {
      onChange({ dietaryPreferences: updated });
    }
  }

  function isDietSelected(option: string): boolean {
    if (option === 'Ninguna') return data.dietaryPreferences.length === 0;
    return data.dietaryPreferences.includes(option);
  }

  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-2xl font-black text-white mb-1">Tu meta y salud</h2>
        <p className="text-slate-400 text-sm">La IA personalizará tu plan según estos objetivos.</p>
      </div>

      {/* Meta principal */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Meta principal</label>
        <div className="grid grid-cols-2 gap-3">
          {goalOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.mainGoal === opt.value}
              onClick={() => onChange({ mainGoal: opt.value, targetWeightLoss: '' })}
              icon={opt.icon}
              label={opt.label}
              description={opt.description}
            />
          ))}
        </div>
      </div>

      {/* Campo condicional: kilos a perder */}
      {data.mainGoal === 'lose_weight' && (
        <div className="space-y-2">
          <label htmlFor="target-weight-loss" className="block text-sm font-semibold text-slate-300">
            ¿Cuántos kilos deseas perder para llegar a tu meta de mantenimiento?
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
      )}

      {/* Preferencias alimentarias (multi-select) */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">
          Preferencias alimentarias{' '}
          <span className="text-slate-500 font-normal">(selecciona todas las que apliquen)</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {dietaryOptions.map((option) => {
            const selected = isDietSelected(option);
            return (
              <motion.button
                key={option}
                type="button"
                onClick={() => toggleDietaryPreference(option)}
                whileTap={{ scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                className={`
                  select-none touch-manipulation rounded-full border px-4 py-1.5 text-sm font-medium transition-colors duration-200
                  ${selected
                    ? 'border-lime-400 bg-lime-400/10 text-lime-400'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-300'
                  }
                `}
              >
                {option}
              </motion.button>
            );
          })}
        </div>

        {/* Campo de texto cuando se selecciona "Otro" */}
        {isOtroSelected && (
          <input
            type="text"
            value={data.dietaryCustom}
            onChange={(e) => onChange({ dietaryCustom: e.target.value })}
            placeholder="Escribe tu preferencia alimentaria…"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white
              placeholder-slate-600 focus:outline-none focus:border-lime-400 focus:ring-1
              focus:ring-lime-400/30 transition-colors text-sm"
          />
        )}
      </div>

      {/* Restricciones médicas (opcional) */}
      <div className="space-y-2">
        <label htmlFor="medical" className="block text-sm font-semibold text-slate-300">
          Restricciones médicas o lesiones{' '}
          <span className="text-slate-500 font-normal">(opcional)</span>
        </label>
        <textarea
          id="medical"
          rows={3}
          value={data.medicalRestrictions}
          onChange={(e) => onChange({ medicalRestrictions: e.target.value })}
          placeholder="Ej: dolor lumbar crónico, rodilla operada, hipertensión..."
          className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
            focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 transition-colors resize-none text-sm"
        />
      </div>
    </div>
  );
}
