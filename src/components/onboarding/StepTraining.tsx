'use client';

import SelectableCard from './SelectableCard';
import { OnboardingFormData } from '@/app/onboarding/page';
import { Building2, Dumbbell, PersonStanding, Sprout, TrendingUp, Flame } from 'lucide-react';

interface StepTrainingProps {
  data: OnboardingFormData;
  onChange: (data: Partial<OnboardingFormData>) => void;
}

const equipmentOptions = [
  { value: 'full_gym', icon: <Building2 size={24} />, label: 'Gimnasio', description: 'Máquinas y pesas' },
  { value: 'dumbbells', icon: <Dumbbell size={24} />, label: 'Mancuernas', description: 'En casa' },
  { value: 'bodyweight', icon: <PersonStanding size={24} />, label: 'Peso corporal', description: 'Sin equipo' },
] as const;

const experienceOptions = [
  { value: 'beginner', icon: <Sprout size={22} />, label: 'Principiante', description: 'Menos de 1 año' },
  { value: 'intermediate', icon: <TrendingUp size={22} />, label: 'Intermedio', description: '1 a 3 años' },
  { value: 'advanced', icon: <Flame size={22} />, label: 'Avanzado', description: 'Más de 3 años' },
] as const;

export default function StepTraining({ data, onChange }: StepTrainingProps) {
  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-2xl font-black text-white mb-1">Tu entrenamiento</h2>
        <p className="text-slate-400 text-sm">Con qué cuentas y dónde estás en tu camino.</p>
      </div>

      {/* Equipamiento disponible */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Equipamiento disponible</label>
        <div className="grid grid-cols-3 gap-3">
          {equipmentOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.equipment === opt.value}
              onClick={() => onChange({ equipment: opt.value })}
              icon={opt.icon}
              label={opt.label}
              description={opt.description}
            />
          ))}
        </div>
      </div>

      {/* Experiencia */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Experiencia entrenando</label>
        <div className="grid grid-cols-3 gap-3">
          {experienceOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.experienceLevel === opt.value}
              onClick={() => onChange({ experienceLevel: opt.value })}
              icon={opt.icon}
              label={opt.label}
              description={opt.description}
            />
          ))}
        </div>
      </div>

      {/* Limitaciones físicas */}
      <div className="space-y-2">
        <label htmlFor="physical-limitations" className="block text-sm font-semibold text-slate-300">
          Lesiones o limitaciones físicas <span className="text-slate-500 font-normal">(opcional)</span>
        </label>
        <textarea
          id="physical-limitations"
          rows={2}
          maxLength={200}
          value={data.physicalLimitations}
          onChange={(e) => onChange({ physicalLimitations: e.target.value })}
          placeholder="Ej: molestia en rodilla derecha, lumbar sensible"
          className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
            focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 transition-colors resize-none text-sm"
        />
      </div>

      {/* Restricciones médicas */}
      <div className="space-y-2">
        <label htmlFor="medical" className="block text-sm font-semibold text-slate-300">
          Condiciones médicas <span className="text-slate-500 font-normal">(opcional)</span>
        </label>
        <textarea
          id="medical"
          rows={2}
          maxLength={500}
          value={data.medicalRestrictions}
          onChange={(e) => onChange({ medicalRestrictions: e.target.value })}
          placeholder="Ej: hipertensión, asma, cirugía reciente…"
          className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
            focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 transition-colors resize-none text-sm"
        />
      </div>
    </div>
  );
}
