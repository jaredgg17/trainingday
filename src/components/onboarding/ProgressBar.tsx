'use client';

interface ProgressBarProps {
  currentStep: number;
  totalSteps: number;
  labels?: string[];
}

export default function ProgressBar({ currentStep, totalSteps, labels }: ProgressBarProps) {
  return (
    <div className="w-full">
      <div className="flex items-center gap-1.5">
        {Array.from({ length: totalSteps }, (_, i) => {
          const stepNum = i + 1;
          const isCompleted = stepNum < currentStep;
          const isActive = stepNum === currentStep;
          return (
            <div
              key={stepNum}
              className={`
                h-1 flex-1 rounded-full transition-all duration-500
                ${isCompleted || isActive ? 'bg-lime-400' : 'bg-slate-800'}
                ${isActive ? 'opacity-100' : isCompleted ? 'opacity-100' : 'opacity-60'}
              `}
            />
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <p className="text-xs text-slate-500">
          Paso <span className="text-lime-400 font-semibold">{currentStep}</span> de {totalSteps}
        </p>
        {labels && labels[currentStep - 1] && (
          <p className="text-xs text-slate-400 font-medium">{labels[currentStep - 1]}</p>
        )}
      </div>
    </div>
  );
}
