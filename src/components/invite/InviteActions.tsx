'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { UserPlus, Zap } from 'lucide-react';
import { connectViaInviteCode } from '@/app/dashboard/league-actions';

/**
 * Botones de la landing de invitación (/invite/[code]).
 *  - mode="connect": visitante CON sesión → conexión directa vía Server Action.
 *  - mode="signup":  visitante SIN sesión → guarda cookie httpOnly y va al onboarding.
 */
interface InviteActionsProps {
  mode: 'connect' | 'signup';
  code: string;
  inviterName: string;
}

export default function InviteActions({ mode, code, inviterName }: InviteActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<'sent' | 'already' | null>(null);

  function handleConnect() {
    setError(null);
    startTransition(async () => {
      const res = await connectViaInviteCode(code);
      if (!res.success) {
        setError(res.error ?? 'No se pudo completar la conexión.');
        return;
      }
      setConnected(res.alreadyFriends ? 'already' : 'sent');
    });
  }

  function handleSignup() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch('/api/invite/set-cookie', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        if (!res.ok) throw new Error(`status ${res.status}`);
      } catch {
        // Sin cookie no hay conexión automática, pero el registro sigue valiendo.
      }
      router.push('/onboarding');
    });
  }

  if (connected) {
    return (
      <div className="space-y-4">
        <p className="text-sm font-semibold text-lime-400">
          {connected === 'sent'
            ? `¡Solicitud enviada a ${inviterName}! Cuando la acepte entrarán a la misma Liga y ambos ganarán un amuleto de racha. 🧊`
            : `${inviterName} ya estaba en tu Liga.`}
        </p>
        <Link
          href="/dashboard"
          className="inline-block rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300"
        >
          Ir a mi Liga
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {mode === 'connect' ? (
        <button
          type="button"
          onClick={handleConnect}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300 disabled:opacity-50"
        >
          <UserPlus size={16} aria-hidden="true" />
          {isPending ? 'Enviando…' : `Enviar solicitud a ${inviterName}`}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleSignup}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300 disabled:opacity-50"
        >
          <Zap size={16} aria-hidden="true" />
          {isPending ? 'Un momento…' : 'Crear cuenta y unirme'}
        </button>
      )}
      {error && <p className="text-xs font-semibold text-rose-400">{error}</p>}
    </div>
  );
}
