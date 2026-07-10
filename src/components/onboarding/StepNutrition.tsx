'use client';

import { motion } from 'framer-motion';
import { OnboardingFormData } from '@/app/onboarding/page';

interface StepNutritionProps {
  data: OnboardingFormData;
  onChange: (data: Partial<OnboardingFormData>) => void;
}

const dietTypeOptions = [
  { value: 'omnivore', label: 'Omnívora' },
  { value: 'vegetarian', label: 'Vegetariana' },
  { value: 'vegan', label: 'Vegana' },
  { value: 'gluten_free', label: 'Sin gluten' },
  { value: 'lactose_free', label: 'Sin lactosa' },
] as const;

const dietaryOptions = ['Ninguna', 'Vegano', 'Vegetariano', 'Keto', 'Sin gluten', 'Paleo', 'Sin lactosa', 'Otro'];

const supplementOptions = [
  { value: 'protein', label: 'Proteína en polvo' },
  { value: 'creatine', label: 'Creatina' },
  { value: 'multivitamin', label: 'Multivitamínico' },
  { value: 'omega3', label: 'Omega-3' },
  { value: 'none', label: 'Ninguno' },
];

export default function StepNutrition({ data, onChange }: StepNutritionProps) {
  const isOtroSelected = data.dietaryPreferences.includes('Otro');

  function toggleDietaryPreference(option: string) {
    if (option === 'Ninguna') {
      onChange({ dietaryPreferences: [], dietaryCustom: '' });
      return;
    }
    const current = data.dietaryPreferences.filter((p) => p !== 'Ninguna');
    const isRemoving = current.includes(option);
    const updated = isRemoving ? current.filter((p) => p !== option) : [...current, option];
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

  function toggleSupplement(value: string) {
    // "Ninguno" es exclusivo: limpia el resto y viceversa.
    if (value === 'none') {
      onChange({ supplements: data.supplements.includes('none') ? [] : ['none'] });
      return;
    }
    const current = data.supplements.filter((s) => s !== 'none');
    const updated = current.includes(value)
      ? current.filter((s) => s !== value)
      : [...current, value];
    onChange({ supplements: updated });
  }

  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-2xl font-black text-white mb-1">Tu alimentación</h2>
        <p className="text-slate-400 text-sm">Para ajustar tus comidas y macronutrientes.</p>
      </div>

      {/* Tipo de dieta (single-select) */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Tipo de dieta</label>
        <div className="flex flex-wrap gap-2">
          {dietTypeOptions.map((opt) => {
            const selected = data.dietType === opt.value;
            return (
              <motion.button
                key={opt.value}
                type="button"
                onClick={() => onChange({ dietType: opt.value })}
                whileTap={{ scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                className={`select-none touch-manipulation rounded-full border px-4 py-1.5 text-sm font-medium transition-colors duration-200 ${
                  selected
                    ? 'border-lime-400 bg-lime-400/10 text-lime-400'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-300'
                }`}
              >
                {opt.label}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Preferencias alimentarias (multi-select) */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">
          Preferencias alimentarias{' '}
          <span className="text-slate-500 font-normal">(las que apliquen)</span>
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
                className={`select-none touch-manipulation rounded-full border px-4 py-1.5 text-sm font-medium transition-colors duration-200 ${
                  selected
                    ? 'border-lime-400 bg-lime-400/10 text-lime-400'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-300'
                }`}
              >
                {option}
              </motion.button>
            );
          })}
        </div>
        {isOtroSelected && (
          <input
            type="text"
            value={data.dietaryCustom}
            onChange={(e) => onChange({ dietaryCustom: e.target.value })}
            placeholder="Escribe tu preferencia alimentaria…"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
              focus:outline-none focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30 transition-colors text-sm"
          />
        )}
      </div>

      {/* Suplementos (checkboxes) */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">
          Suplementos actuales <span className="text-slate-500 font-normal">(opcional)</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          {supplementOptions.map((opt) => {
            const checked = data.supplements.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggleSupplement(opt.value)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  checked
                    ? 'border-lime-400 bg-lime-400/10 text-white'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    checked ? 'border-lime-400 bg-lime-400 text-black' : 'border-slate-600'
                  }`}
                >
                  {checked && (
                    <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 12 12">
                      <path d="M10 3L5 8.5 2 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Restricciones / alergias alimentarias */}
      <div className="space-y-2">
        <label htmlFor="food-restrictions" className="block text-sm font-semibold text-slate-300">
          Restricciones o alergias <span className="text-slate-500 font-normal">(opcional)</span>
        </label>
        <textarea
          id="food-restrictions"
          rows={2}
          maxLength={200}
          value={data.foodRestrictions}
          onChange={(e) => onChange({ foodRestrictions: e.target.value })}
          placeholder="Ej: no marisco, alérgico a nueces, no cebolla"
          className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
            focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 transition-colors resize-none text-sm"
        />
      </div>
    </div>
  );
}
