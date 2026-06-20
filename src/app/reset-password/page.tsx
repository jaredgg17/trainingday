'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, Check, X, CheckCircle2 } from 'lucide-react';
import { PASSWORD_RULES, PASSWORD_MIN } from '@/lib/password';

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const failing = PASSWORD_RULES.filter((r) => !r.test(password));
  const canSubmit = Boolean(token) && failing.length === 0 && !loading;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudo restablecer la contraseña.');
        return;
      }
      setDone(true);
    } catch {
      setError('No se pudo conectar. Intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="space-y-4 text-center">
        <h1 className="text-2xl font-black text-white">Enlace inválido</h1>
        <p className="text-sm text-slate-400">
          Falta el token. Solicita un nuevo enlace desde &quot;¿Olvidaste tu contraseña?&quot;.
        </p>
        <Link href="/forgot-password" className="inline-block text-sm font-semibold text-lime-400 hover:text-lime-300">
          Solicitar enlace
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 size={48} className="mx-auto text-lime-400" aria-hidden="true" />
        <h1 className="text-2xl font-black text-white">Contraseña actualizada</h1>
        <p className="text-sm text-slate-400">Ya puedes iniciar sesión con tu nueva contraseña.</p>
        <Link
          href="/"
          className="inline-block rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300"
        >
          Iniciar sesión
        </Link>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-black text-white">Nueva contraseña</h1>
      <p className="mt-2 text-sm text-slate-400">Elige una contraseña segura para tu cuenta.</p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={`Mínimo ${PASSWORD_MIN} caracteres`}
          className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600 outline-none transition-colors focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30"
        />
        {password.length > 0 && (
          <ul className="space-y-1">
            {PASSWORD_RULES.map((rule) => {
              const okRule = rule.test(password);
              return (
                <li
                  key={rule.label}
                  className={`flex items-center gap-1.5 text-xs ${okRule ? 'text-lime-400' : 'text-slate-500'}`}
                >
                  {okRule ? <Check size={13} /> : <X size={13} />}
                  {rule.label}
                </li>
              );
            })}
          </ul>
        )}
        {error && (
          <div className="rounded-xl border border-red-800/60 bg-red-950/40 px-4 py-3">
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}
        <button
          type="submit"
          disabled={!canSubmit}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-lime-400 text-sm font-bold text-black transition-all hover:bg-lime-300 active:scale-[0.98] disabled:opacity-60"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : null}
          Restablecer contraseña
        </button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-950 px-6 py-10">
      <Link
        href="/"
        className="flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-lime-400"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Volver
      </Link>
      <div className="mx-auto mt-16 w-full max-w-sm">
        <Suspense fallback={<Loader2 size={20} className="mx-auto animate-spin text-lime-400" />}>
          <ResetForm />
        </Suspense>
      </div>
    </div>
  );
}
