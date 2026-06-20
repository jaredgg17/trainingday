'use client';

import { useEffect } from 'react';

/**
 * Registra el service worker (solo en producción, para no interferir con HMR).
 * Registrar no es setState → no aplica la regla react-hooks/set-state-in-effect.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Registro fallido — la app sigue funcionando sin PWA.
      });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }, []);

  return null;
}
