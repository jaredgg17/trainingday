'use client';

import SelectableCard from './SelectableCard';
import { OnboardingFormData } from '@/app/onboarding/page';

interface StepBiometricsProps {
  data: OnboardingFormData;
  onChange: (data: Partial<OnboardingFormData>) => void;
}

const genderOptions = [
  { value: 'male', icon: '♂', label: 'Masculino' },
  { value: 'female', icon: '♀', label: 'Femenino' },
  { value: 'other', icon: '⊙', label: 'Otro' },
] as const;

export default function StepBiometrics({ data, onChange }: StepBiometricsProps) {
  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-2xl font-black text-white mb-1">Tu perfil</h2>
        <p className="text-slate-400 text-sm">La IA los usará para calcular tus necesidades exactas.</p>
      </div>

      {/* Nombre y apellido */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <label htmlFor="firstName" className="block text-sm font-semibold text-slate-300">
            Nombre
          </label>
          <input
            id="firstName"
            type="text"
            maxLength={50}
            value={data.firstName}
            onChange={(e) => onChange({ firstName: e.target.value })}
            placeholder="Tu nombre"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
              focus:outline-none focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30 transition-colors"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="lastName" className="block text-sm font-semibold text-slate-300">
            Apellido
          </label>
          <input
            id="lastName"
            type="text"
            maxLength={50}
            value={data.lastName}
            onChange={(e) => onChange({ lastName: e.target.value })}
            placeholder="Tu apellido"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
              focus:outline-none focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30 transition-colors"
          />
        </div>
      </div>

      {/* Género */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-300">Género</label>
        <div className="grid grid-cols-3 gap-3">
          {genderOptions.map((opt) => (
            <SelectableCard
              key={opt.value}
              selected={data.gender === opt.value}
              onClick={() => onChange({ gender: opt.value })}
              icon={opt.icon}
              label={opt.label}
            />
          ))}
        </div>
      </div>

      {/* Edad */}
      <div className="space-y-2">
        <label htmlFor="age" className="block text-sm font-semibold text-slate-300">
          Edad <span className="text-slate-500 font-normal">(años)</span>
        </label>
        <input
          id="age"
          type="number"
          min={10}
          max={100}
          value={data.age}
          onChange={(e) => onChange({ age: e.target.value })}
          placeholder="25"
          className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
            focus:outline-none focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30 transition-colors"
        />
      </div>

      {/* Altura y Peso */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <label htmlFor="height" className="block text-sm font-semibold text-slate-300">
            Estatura <span className="text-slate-500 font-normal">(cm)</span>
          </label>
          <input
            id="height"
            type="number"
            min={100}
            max={250}
            value={data.heightCm}
            onChange={(e) => onChange({ heightCm: e.target.value })}
            placeholder="170"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
              focus:outline-none focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30 transition-colors"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="weight" className="block text-sm font-semibold text-slate-300">
            Peso <span className="text-slate-500 font-normal">(kg)</span>
          </label>
          <input
            id="weight"
            type="number"
            min={30}
            max={300}
            step={0.1}
            value={data.weightKg}
            onChange={(e) => onChange({ weightKg: e.target.value })}
            placeholder="70"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600
              focus:outline-none focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30 transition-colors"
          />
        </div>
      </div>
    </div>
  );
}
