'use client';

import { useEffect } from 'react';

/**
 * Registra el service worker (solo en producción, para no interferir con HMR).
 * Registrar no es setState → no aplica la regla react-hooks/set-state-in-effect.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    // En desarrollo, un SW previamente registrado (p. ej. de un `next start`)
    // sirve chunks de `/_next/static` con cache-first y rompe el HMR de Turbopack
    // (ChunkLoadError → la página no hidrata). Lo des-registramos y limpiamos
    // cachés para que el navegador de dev se auto-repare.
    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
      if (typeof caches !== 'undefined') {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
      }
      return;
    }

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
