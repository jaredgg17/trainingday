'use client';

import { ReactNode } from 'react';
import { motion } from 'framer-motion';

interface SelectableCardProps {
  selected: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  description?: string;
  className?: string;
}

export default function SelectableCard({
  selected,
  onClick,
  icon,
  label,
  description,
  className = '',
}: SelectableCardProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      className={`
        relative flex flex-col items-center justify-center gap-2 rounded-xl border p-4
        text-center select-none touch-manipulation antialiased cursor-pointer
        transition-colors duration-200
        ${selected
          ? 'border-lime-400 bg-slate-800 text-white shadow-lg shadow-lime-400/10'
          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:bg-slate-800/60'
        }
        ${className}
      `}
    >
      {selected && (
        <span className="absolute top-2 right-2 flex h-4 w-4 items-center justify-center rounded-full bg-lime-400">
          <svg className="h-2.5 w-2.5 text-black" fill="currentColor" viewBox="0 0 12 12">
            <path d="M10 3L5 8.5 2 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </svg>
        </span>
      )}
      <span className={`text-2xl ${selected ? 'text-lime-400' : 'text-slate-400'}`}>
        {icon}
      </span>
      <span className="text-sm font-semibold leading-tight">{label}</span>
      {description && (
        <span className="text-xs text-slate-500 leading-tight">{description}</span>
      )}
    </motion.button>
  );
}
