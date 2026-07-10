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
  Monitor,
  Footprints,
  HardHat,
} from 'lucide-react';

const jobOptions = [
  { value: 'sedentary', icon: <Monitor size={22} />, label: 'Sedentario', description: 'Escritorio / remoto' },
  { value: 'light', icon: <Footprints size={22} />, label: 'Moderado', description: 'De pie, caminas' },
  { value: 'active', icon: <HardHat size={22} />, label: 'Activo', description: 'Físico, carga' },
] as const;

const STRESS_LABELS = ['Muy bajo', 'Bajo', 'Moderado', 'Alto', 'Muy alto'];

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

      {/* Tipo de trabajo */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Tipo de trabajo</label>
        <div className="grid grid-cols-3 gap-3">
          {jobOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.jobType === opt.value}
              onClick={() => onChange({ jobType: opt.value })}
              icon={opt.icon}
              label={opt.label}
              description={opt.description}
            />
          ))}
        </div>
      </div>

      {/* Horas de sueño */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="sleep-hours" className="block text-sm font-semibold text-slate-300">
            Horas de sueño por noche
          </label>
          <span className="text-sm font-black text-lime-400">{data.sleepHours} h</span>
        </div>
        <input
          id="sleep-hours"
          type="range"
          min={4}
          max={10}
          step={1}
          value={data.sleepHours}
          onChange={(e) => onChange({ sleepHours: Number(e.target.value) })}
          className="w-full accent-lime-400"
        />
        <div className="flex justify-between text-xs text-slate-600">
          <span>4 h</span>
          <span>10 h</span>
        </div>
      </div>

      {/* Nivel de estrés */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Nivel de estrés habitual</label>
        <div className="grid grid-cols-5 gap-2">
          {STRESS_LABELS.map((label, i) => {
            const value = i + 1;
            const selected = data.stressLevel === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => onChange({ stressLevel: value })}
                className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 transition-colors ${
                  selected
                    ? 'border-lime-400 bg-slate-800 text-white'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                }`}
              >
                <span className={`text-base font-black ${selected ? 'text-lime-400' : 'text-slate-300'}`}>
                  {value}
                </span>
                <span className="text-[10px] leading-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Comidas al día (hábito actual) */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">
          ¿Cuántas comidas haces al día actualmente?
        </label>
        <div className="grid grid-cols-5 gap-2">
          {[2, 3, 4, 5, 6].map((n) => {
            const selected = data.mealsPerDayHabit === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => onChange({ mealsPerDayHabit: n })}
                className={`rounded-xl border py-3 text-sm font-bold transition-colors ${
                  selected
                    ? 'border-lime-400 bg-slate-800 text-lime-400'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
