// Helper de notificaciones Web Push (lado cliente). "Preparado": funciona en
// local con una notificación de confirmación; si hay NEXT_PUBLIC_VAPID_PUBLIC_KEY
// además se suscribe y registra la suscripción en el servidor.

export type PushResult = 'unsupported' | 'denied' | 'enabled-local' | 'subscribed' | 'error';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export async function enableNotifications(): Promise<PushResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  // Sin SW o sin VAPID: confirmación local (preparado, sin backend de envío).
  if (!('serviceWorker' in navigator) || !vapid) {
    try {
      const reg = await navigator.serviceWorker?.ready;
      reg?.showNotification('Recordatorios activados', {
        body: 'Te avisaremos para que no rompas tu racha. 🔥',
        icon: '/icon-192.png',
      });
    } catch {
      // ignorar
    }
    return 'enabled-local';
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid) as BufferSource,
    });
    const keys = sub.toJSON().keys ?? {};
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint, keys }),
    });
    return 'subscribed';
  } catch {
    return 'error';
  }
}
