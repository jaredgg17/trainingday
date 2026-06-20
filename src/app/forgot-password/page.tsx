'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
    } catch {
      // Respuesta genérica de todas formas (no revelamos nada).
    } finally {
      setLoading(false);
      setSent(true);
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-950 px-6 py-10">
      <Link
        href="/"
        className="flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-lime-400"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Volver
      </Link>

      <div className="mx-auto mt-16 w-full max-w-sm">
        {sent ? (
          <div className="space-y-4 text-center">
            <MailCheck size={48} className="mx-auto text-lime-400" aria-hidden="true" />
            <h1 className="text-2xl font-black text-white">Revisa tu correo</h1>
            <p className="text-sm leading-relaxed text-slate-400">
              Si existe una cuenta con ese correo, te enviamos un enlace para restablecer tu
              contraseña. El enlace expira en 1 hora.
            </p>
            <Link href="/" className="inline-block text-sm font-semibold text-lime-400 hover:text-lime-300">
              Volver al inicio
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-black text-white">¿Olvidaste tu contraseña?</h1>
            <p className="mt-2 text-sm text-slate-400">
              Ingresa tu correo y te enviaremos un enlace para crear una nueva.
            </p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@email.com"
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600 outline-none transition-colors focus:border-lime-400 focus:ring-1 focus:ring-lime-400/30"
              />
              <button
                type="submit"
                disabled={loading || !email}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-lime-400 text-sm font-bold text-black transition-all hover:bg-lime-300 active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                Enviar enlace
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
