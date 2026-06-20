'use client';

import SelectableCard from './SelectableCard';
import { OnboardingFormData } from '@/app/onboarding/page';
import {
  Sofa,
  PersonStanding,
  Bike,
  Dumbbell,
  Zap,
  Home,
  Building2,
} from 'lucide-react';

interface StepLifestyleProps {
  data: OnboardingFormData;
  onChange: (data: Partial<OnboardingFormData>) => void;
}

const activityOptions = [
  {
    value: 'sedentary',
    icon: <Sofa size={22} />,
    label: 'Sedentario',
    description: 'Trabajo de escritorio, poco movimiento',
  },
  {
    value: 'light',
    icon: <PersonStanding size={22} />,
    label: 'Ligero',
    description: '1–2 días de ejercicio por semana',
  },
  {
    value: 'moderate',
    icon: <Bike size={22} />,
    label: 'Moderado',
    description: '3–4 días de ejercicio por semana',
  },
  {
    value: 'active',
    icon: <Dumbbell size={22} />,
    label: 'Activo',
    description: '5–6 días de ejercicio por semana',
  },
  {
    value: 'very_active',
    icon: <Zap size={22} />,
    label: 'Muy Activo',
    description: 'Entreno intenso diario o 2× al día',
  },
] as const;

const locationOptions = [
  {
    value: 'home',
    icon: <Home size={28} />,
    label: 'Casa',
    description: 'Ejercicios sin equipo o con mancuernas',
  },
  {
    value: 'gym',
    icon: <Building2 size={28} />,
    label: 'Gimnasio',
    description: 'Acceso a máquinas y pesas libres',
  },
] as const;

export default function StepLifestyle({ data, onChange }: StepLifestyleProps) {
  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-2xl font-black text-white mb-1">Tu estilo de vida</h2>
        <p className="text-slate-400 text-sm">Esto nos permite ajustar la intensidad y el tipo de entrenamiento.</p>
      </div>

      {/* Nivel de actividad */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Nivel de actividad actual</label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {activityOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.activityLevel === opt.value}
              onClick={() => onChange({ activityLevel: opt.value })}
              icon={opt.icon}
              label={opt.label}
              description={opt.description}
              className="py-4"
            />
          ))}
        </div>
      </div>

      {/* Lugar de entrenamiento */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">¿Dónde entrenas?</label>
        <div className="grid grid-cols-2 gap-4">
          {locationOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.trainingLocation === opt.value}
              onClick={() => onChange({ trainingLocation: opt.value })}
              icon={opt.icon}
              label={opt.label}
              description={opt.description}
              className="py-5"
            />
          ))}
        </div>
      </div>

      {/* Horas disponibles */}
      <div className="space-y-2">
        <label htmlFor="weekly-time" className="block text-sm font-semibold text-slate-300">
          Tiempo disponible para entrenar{' '}
          <span className="text-slate-500 font-normal">(horas por semana)</span>
        </label>
        <input
          id="weekly-time"
          type="number"
          min={1}
          max={40}
          value={data.weeklyTimeHours}
          onChange={(e) => onChange({ weeklyTimeHours: e.target.value })}
          placeholder="5"
          className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
            focus:outline-none focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30 transition-colors"
        />
        <p className="text-xs text-slate-500">Incluye tiempo de calentamiento y enfriamiento.</p>
      </div>
    </div>
  );
}
