'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useDialog } from '@/hooks/useDialog';
import type { Tab } from './DashboardTabs';

interface MoreSheetProps {
  open: boolean;
  onClose: () => void;
  tabs: { id: Tab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }[];
  activeTab: Tab;
  onSelect: (id: Tab) => void;
}

/**
 * Bottom sheet móvil con las secciones secundarias (Mi Semana, Progreso,
 * Historial, Ajustes) que se agrupan detrás del botón central "Más".
 * Cierra con Escape, tocando fuera o al seleccionar una opción.
 */
export default function MoreSheet({ open, onClose, tabs, activeTab, onSelect }: MoreSheetProps) {
  const dialogRef = useDialog<HTMLDivElement>(open, onClose);

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            key="more-backdrop"
            className="fixed inset-0 z-50 bg-slate-950/70 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* Panel deslizable */}
          <motion.div
            key="more-panel"
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Más secciones"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border-t border-zinc-800/60
              bg-zinc-950 p-4 pb-[env(safe-area-inset-bottom)] md:hidden"
          >
            {/* Indicador decorativo de "arrastrable" */}
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-700" aria-hidden="true" />

            <ul className="space-y-1">
              {tabs.map(({ id, label, Icon }) => {
                const active = id === activeTab;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(id);
                        onClose();
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left
                        transition-colors ${
                          active
                            ? 'border border-lime-400/25 bg-lime-400/10 text-lime-400'
                            : 'text-slate-300 hover:bg-zinc-900'
                        }`}
                    >
                      <Icon
                        size={22}
                        aria-hidden="true"
                        className={active ? 'text-lime-400' : 'text-slate-400'}
                      />
                      <span className="text-sm font-bold tracking-wide">{label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
