'use client';

import { useSyncExternalStore } from 'react';

/**
 * Store global de ajustes de UI respaldado en localStorage.
 *
 * Usa `useSyncExternalStore` (no Context) por tres razones:
 *  1. Es un store de módulo → cualquier componente del árbol (Preloader del
 *     onboarding, CelebrationOverlay y HydrationWidget del dashboard) lee el
 *     mismo estado sin necesidad de envolver el layout en un Provider.
 *  2. `getServerSnapshot` devuelve los valores por defecto durante el SSR y la
 *     hidratación inicial → cero advertencias de hydration mismatch.
 *  3. Evita por completo la regla de lint `react-hooks/set-state-in-effect`
 *     (React Compiler), ya que nunca hacemos setState dentro de un efecto.
 */

export interface Settings {
  /** Sonidos de UI: preloader-glitch + sonidos de completado. */
  soundEnabled: boolean;
  /** Explosión de canvas-confetti al llegar al 100% del día. */
  neonAnimations: boolean;
  /** Meta diaria de hidratación en litros (incrementos de 0.25L). */
  hydrationTarget: number;
}

const STORAGE_KEY = 'td_settings';

export const DEFAULT_SETTINGS: Settings = {
  soundEnabled: true,
  neonAnimations: true,
  hydrationTarget: 2.5,
};

export const HYDRATION_STEP = 0.25;
export const HYDRATION_MIN = 1;
export const HYDRATION_MAX = 5;

const listeners = new Set<() => void>();

// `snapshot` debe mantener estabilidad referencial entre lecturas que no cambian,
// o useSyncExternalStore entra en un bucle de re-render. Solo se reasigna cuando
// realmente cambia algún valor.
let snapshot: Settings = DEFAULT_SETTINGS;
let initialized = false;

function computeSnapshot(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
      neonAnimations:
        typeof parsed.neonAnimations === 'boolean' ? parsed.neonAnimations : DEFAULT_SETTINGS.neonAnimations,
      hydrationTarget:
        typeof parsed.hydrationTarget === 'number' && Number.isFinite(parsed.hydrationTarget)
          ? clampHydration(parsed.hydrationTarget)
          : DEFAULT_SETTINGS.hydrationTarget,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Acota la meta de hidratación al rango permitido y la redondea al step. */
export function clampHydration(liters: number): number {
  const clamped = Math.min(HYDRATION_MAX, Math.max(HYDRATION_MIN, liters));
  return Math.round(clamped / HYDRATION_STEP) * HYDRATION_STEP;
}

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(callback: () => void): () => void {
  // Primera suscripción en cliente: hidrata el snapshot real desde localStorage.
  // React vuelve a leer getSnapshot tras subscribe y re-renderiza si cambió,
  // sin tocar el HTML del servidor (que usó getServerSnapshot).
  if (!initialized) {
    initialized = true;
    snapshot = computeSnapshot();
  }

  listeners.add(callback);

  // Sincronización entre pestañas.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      snapshot = computeSnapshot();
      callback();
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

function getSnapshot(): Settings {
  return snapshot;
}

function getServerSnapshot(): Settings {
  return DEFAULT_SETTINGS;
}

/** Lectura imperativa del estado actual (para usar dentro de efectos/handlers). */
export function getSettings(): Settings {
  return snapshot;
}

/** Aplica un parche parcial, persiste en localStorage y notifica a los oyentes. */
export function updateSettings(patch: Partial<Settings>): void {
  const next: Settings = {
    ...snapshot,
    ...patch,
    ...(patch.hydrationTarget !== undefined
      ? { hydrationTarget: clampHydration(patch.hydrationTarget) }
      : {}),
  };

  // No reasignar si nada cambió (mantiene estabilidad referencial).
  if (
    next.soundEnabled === snapshot.soundEnabled &&
    next.neonAnimations === snapshot.neonAnimations &&
    next.hydrationTarget === snapshot.hydrationTarget
  ) {
    return;
  }

  snapshot = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // localStorage bloqueado (modo privado / cuota) — el estado en memoria sigue válido.
  }
  emit();
}

/** Hook reactivo que devuelve el estado completo de ajustes. */
export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
