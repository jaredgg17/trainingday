'use client';

import { useState } from 'react';
import { Eye, EyeOff, Loader2, Check, X } from 'lucide-react';
import { signIn } from 'next-auth/react';
import { PASSWORD_MIN, PASSWORD_RULES, passwordIssues } from '@/lib/password';

interface StepRegisterProps {
  onAuthenticated: () => void;
}

type Mode = 'register' | 'login';

export default function StepRegister({ onAuthenticated }: StepRegisterProps) {
  const [mode, setMode] = useState<Mode>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setPassword('');
  }

  async function handleRegister() {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Error al crear la cuenta.');

    const result = await signIn('credentials', { email, password, redirect: false });
    // Mensaje neutro: no confirmamos si el correo ya existía (anti-enumeración).
    if (result?.error)
      throw new Error('No pudimos completar el registro con esos datos. Si ya tienes una cuenta, inicia sesión.');
  }

  async function handleLogin() {
    const result = await signIn('credentials', { email, password, redirect: false });
    if (result?.error) throw new Error('Correo o contraseña incorrectos.');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'register') {
        await handleRegister();
      } else {
        await handleLogin();
      }

      // La sesión ya quedó escrita por NextAuth. Delegamos en el padre la
      // verificación del perfil y la navegación (Preloader→dashboard si ya está
      // registrado, o el formulario si falta onboarding). Mantenemos el spinner
      // activo: el padre desmontará este componente al tomar el control.
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado.');
      setLoading(false);
    }
  }

  const isRegister = mode === 'register';
  const passwordOk = !isRegister || passwordIssues(password).length === 0;
  const canSubmit = !loading && email.trim().length > 0 && password.length > 0 && passwordOk;

  return (
    <div className="space-y-7">
      {/* Title */}
      <div>
        <h2 className="text-2xl font-black text-white mb-1">
          {isRegister ? 'Crea tu cuenta' : 'Bienvenido de vuelta'}
        </h2>
        <p className="text-slate-400 text-sm">
          {isRegister
            ? 'Tu plan es 100% personalizado — necesitamos guardarlo en un lugar seguro.'
            : 'Inicia sesión para acceder a tu plan personalizado.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Email */}
        <div className="space-y-2">
          <label htmlFor="auth-email" className="block text-sm font-semibold text-slate-300">
            Correo electrónico
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@email.com"
            required
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white
              placeholder-slate-600 focus:outline-none focus:border-lime-400 focus:ring-1
              focus:ring-lime-400/30 transition-colors"
          />
        </div>

        {/* Password */}
        <div className="space-y-2">
          <label htmlFor="auth-password" className="block text-sm font-semibold text-slate-300">
            Contraseña
          </label>
          <div className="relative">
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isRegister ? `Mínimo ${PASSWORD_MIN} caracteres` : 'Tu contraseña'}
              minLength={isRegister ? PASSWORD_MIN : 1}
              required
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 pr-12 text-white
                placeholder-slate-600 focus:outline-none focus:border-lime-400 focus:ring-1
                focus:ring-lime-400/30 transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {isRegister && password.length === 0 && (
            <p className="text-xs text-slate-500">
              Mínimo {PASSWORD_MIN} caracteres, con letras y números.
            </p>
          )}
          {isRegister && password.length > 0 && (
            <ul className="space-y-1 pt-0.5">
              {PASSWORD_RULES.map((rule) => {
                const ok = rule.test(password);
                return (
                  <li
                    key={rule.label}
                    className={`flex items-center gap-1.5 text-xs transition-colors ${
                      ok ? 'text-lime-400' : 'text-slate-500'
                    }`}
                  >
                    {ok ? <Check size={13} /> : <X size={13} />}
                    {rule.label}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Olvidé mi contraseña (solo en modo login) */}
        {!isRegister && (
          <div className="text-right">
            <a
              href="/forgot-password"
              className="text-xs font-semibold text-lime-400 transition-colors hover:text-lime-300"
            >
              ¿Olvidaste tu contraseña?
            </a>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="rounded-xl border border-red-800/60 bg-red-950/40 px-4 py-3">
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full flex h-12 items-center justify-center gap-2 rounded-xl bg-lime-400 text-sm
            font-bold text-black hover:bg-lime-300 active:scale-[0.98] transition-all duration-150
            disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              {isRegister ? 'Creando cuenta...' : 'Iniciando sesión...'}
            </>
          ) : isRegister ? (
            'Crear cuenta y continuar'
          ) : (
            'Iniciar sesión'
          )}
        </button>
      </form>

      {/* Toggle */}
      <p className="text-center text-sm text-slate-500">
        {isRegister ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?'}{' '}
        <button
          type="button"
          onClick={() => switchMode(isRegister ? 'login' : 'register')}
          className="font-semibold text-lime-400 hover:text-lime-300 transition-colors"
        >
          {isRegister ? 'Iniciar sesión' : 'Regístrate gratis'}
        </button>
      </p>
    </div>
  );
}
