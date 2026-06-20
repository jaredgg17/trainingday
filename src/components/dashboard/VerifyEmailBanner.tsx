'use client';

import { useState } from 'react';
import { MailWarning, Loader2, Check, X } from 'lucide-react';

export default function VerifyEmailBanner() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  async function handleResend() {
    setState('sending');
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' });
      setState(res.ok ? 'sent' : 'error');
    } catch {
      setState('error');
    }
  }

  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border border-amber-700/40 bg-amber-950/30 px-4 py-3"
    >
      <MailWarning size={18} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-amber-200">Verifica tu correo</p>
        <p className="mt-0.5 text-xs leading-relaxed text-amber-200/70">
          {state === 'sent'
            ? 'Te enviamos un nuevo enlace de verificación. Revisa tu bandeja de entrada.'
            : state === 'error'
              ? 'No se pudo enviar el correo. Inténtalo de nuevo en un momento.'
              : 'Confirma tu dirección para asegurar tu cuenta. Puedes seguir usando la app mientras tanto.'}
        </p>
        {state !== 'sent' && (
          <button
            type="button"
            onClick={handleResend}
            disabled={state === 'sending'}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 transition-colors hover:text-amber-200 disabled:opacity-50"
          >
            {state === 'sending' ? <Loader2 size={13} className="animate-spin" /> : null}
            Reenviar correo de verificación
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Descartar"
        className="shrink-0 rounded-lg p-1 text-amber-300/70 transition-colors hover:text-amber-200"
      >
        {state === 'sent' ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}
      </button>
    </div>
  );
}
