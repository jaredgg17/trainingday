'use client'

import { useState, Suspense } from 'react'
import { motion } from 'framer-motion'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { signIn } from 'next-auth/react'
import {
  Zap, BarChart3, Trophy, ArrowRight,
  Flame, Droplets, Brain, Loader2, AlertCircle,
} from 'lucide-react'
import Preloader from '@/components/ui/Preloader'

/* ── Animation Variants ──────────────────────────────────────────────── */
const container = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.14, delayChildren: 0.06 },
  },
}

const item = {
  hidden: { opacity: 0, y: 28 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring' as const, stiffness: 280, damping: 26 },
  },
}

// Section that also orchestrates its own children (athletes + steps)
const sectionStagger = {
  hidden: { opacity: 0, y: 28 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring' as const,
      stiffness: 280,
      damping: 26,
      staggerChildren: 0.2,
      delayChildren: 0.1,
    },
  },
}

const slideLeft = {
  hidden: { opacity: 0, x: -52 },
  show: {
    opacity: 1,
    x: 0,
    transition: { type: 'spring' as const, stiffness: 200, damping: 28 },
  },
}

const slideRight = {
  hidden: { opacity: 0, x: 52 },
  show: {
    opacity: 1,
    x: 0,
    transition: { type: 'spring' as const, stiffness: 200, damping: 28 },
  },
}

/* ── OAuth Error Banner ──────────────────────────────────────────────── */
const OAUTH_ERRORS: Record<string, string> = {
  OAuthCallbackError:     'Error al conectar con Google. Por favor intenta de nuevo.',
  OAuthSignin:            'No se pudo iniciar la autenticación con Google.',
  OAuthAccountNotLinked:  'Este correo ya está asociado a otra cuenta. Inicia sesión con tu contraseña.',
  Callback:               'Error durante el proceso de autenticación. Intenta de nuevo.',
  AccessDenied:           'Acceso denegado. Verifica los permisos de tu cuenta de Google.',
  Verification:           'El enlace de verificación expiró o ya fue utilizado.',
  Default:                'Ocurrió un error al iniciar sesión. Por favor intenta de nuevo.',
}

function AuthErrorBanner() {
  const searchParams = useSearchParams()
  const error = searchParams.get('error')
  if (!error) return null
  const message = OAUTH_ERRORS[error] ?? OAUTH_ERRORS.Default
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-red-800/60 bg-red-950/40 px-4 py-3">
      <AlertCircle size={15} className="mt-0.5 shrink-0 text-red-400" />
      <p className="text-sm text-red-400">{message}</p>
    </div>
  )
}

/* ── Dashboard Mock (Hero right-column) ──────────────────────────────── */
function DashboardMock() {
  const progress = 0.72
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - progress)

  return (
    <div className="relative w-full max-w-[340px] mx-auto">
      {/* Ambient neon glow */}
      <div className="absolute -inset-4 rounded-[2rem] bg-lime-400/8 blur-3xl" />

      {/* Card */}
      <div
        className="relative rounded-3xl border border-zinc-800 bg-zinc-950/95 p-6 backdrop-blur-sm"
        style={{ boxShadow: '0 0 50px rgba(163,230,53,0.12)' }}
      >
        {/* Header row */}
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-zinc-500">Hoy, martes</p>
            <p className="text-base font-bold text-white">Mi Dashboard</p>
          </div>
          <div className="flex items-center gap-1.5 rounded-full border border-lime-400/25 bg-lime-400/8 px-3 py-1">
            <Flame size={11} className="text-lime-400" />
            <span className="text-[11px] font-bold text-lime-400">7 días</span>
          </div>
        </div>

        {/* Ring + stats */}
        <div className="mb-5 flex items-center gap-5">
          {/* Activity ring */}
          <div className="relative flex-shrink-0">
            <svg width="116" height="116" className="-rotate-90">
              <circle cx="58" cy="58" r={radius} fill="none" stroke="#27272a" strokeWidth="10" />
              <circle
                cx="58" cy="58" r={radius}
                fill="none"
                stroke="#a3e635"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-black text-white">72%</span>
              <span className="text-[9px] text-zinc-500 uppercase tracking-wider">meta</span>
            </div>
          </div>

          {/* Calories + hydration */}
          <div className="flex-1 space-y-3.5">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-zinc-500">Calorías</p>
              <p className="text-2xl font-black leading-none text-white">1,847</p>
              <p className="mt-0.5 text-[10px] text-zinc-600">/ 2,560 kcal</p>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Droplets size={11} className="text-cyan-400" />
                  <span className="text-[10px] uppercase tracking-widest text-zinc-500">Hidratación</span>
                </div>
                <span className="text-[11px] font-bold text-cyan-400">1.50 L</span>
              </div>
              <div className="h-1.5 rounded-full bg-zinc-800">
                <div className="h-1.5 w-[60%] rounded-full bg-cyan-400" />
              </div>
            </div>
          </div>
        </div>

        {/* Meal slots */}
        <div className="space-y-2">
          {[
            { label: 'Desayuno', kcal: 480, done: true },
            { label: 'Comida', kcal: 720, done: true },
            { label: 'Cena', kcal: 647, done: false },
          ].map((m) => (
            <div
              key={m.label}
              className="flex items-center justify-between rounded-xl border border-zinc-800/50 bg-zinc-900/60 px-4 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <div className={`h-2 w-2 rounded-full ${m.done ? 'bg-lime-400' : 'bg-zinc-700'}`} />
                <span className="text-sm font-medium text-zinc-300">{m.label}</span>
              </div>
              <span className={`text-xs font-semibold ${m.done ? 'text-lime-400' : 'text-zinc-600'}`}>
                {m.kcal} kcal
              </span>
            </div>
          ))}
        </div>

        {/* Bottom micro-badge */}
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-zinc-800/60 bg-zinc-900/40 py-2">
          <Trophy size={12} className="text-lime-400" />
          <span className="text-[11px] font-semibold text-zinc-400">¡Completa la cena para cerrar el día!</span>
        </div>
      </div>
    </div>
  )
}

/* ── Main Landing Client Component ───────────────────────────────────── */
export default function LandingClient() {
  const [preloaderDone, setPreloaderDone] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)

  async function handleLogin() {
    try {
      setLoginLoading(true)
      await signIn('google', { callbackUrl: '/dashboard' })
    } catch {
      // signIn redirige en caso de éxito; este bloque solo cubre errores JS pre-redirect
      setLoginLoading(false)
    }
  }

  return (
    <>
      {/* Preloader — fixed overlay, manages its own fade-out then calls onComplete */}
      {!preloaderDone && (
        <Preloader onComplete={() => setPreloaderDone(true)} />
      )}

      {/* ── Landing Page ─────────────────────────────────────────────── */}
      <motion.div
        variants={container}
        initial="hidden"
        animate={preloaderDone ? 'show' : 'hidden'}
        className="relative min-h-[100dvh] bg-black text-white"
      >
        {/* Background radial glow */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 45% at 50% -5%, rgba(163,230,53,0.07) 0%, transparent 60%)',
          }}
        />

        {/* ── Navbar ─────────────────────────────────────────────────── */}
        <motion.header
          variants={item}
          className="sticky top-0 z-50 border-b border-zinc-800/50 bg-black/75 backdrop-blur-md pt-[env(safe-area-inset-top)]"
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-10">
            <div className="flex items-center gap-2.5">
              <Image
                src="/logobg.png"
                alt="Training Day"
                width={30}
                height={30}
                preload
              />
              <span className="hidden font-bold tracking-wider text-white sm:inline">
                Training Day
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogin}
              disabled={loginLoading}
              className="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900/80 px-4 py-2
                text-sm font-medium text-white transition-all duration-150
                hover:border-zinc-500 hover:bg-zinc-800 active:scale-[0.97]
                disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loginLoading && <Loader2 size={13} className="animate-spin" />}
              Iniciar Sesión
            </button>
          </div>
        </motion.header>

        <main className="relative z-10">

          {/* ── Hero ───────────────────────────────────────────────────── */}
          <motion.section variants={item} className="mx-auto max-w-7xl px-6 py-16 sm:px-10 lg:py-24">
            <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-2">

              {/* Left — copy + form */}
              <div className="space-y-8">
                <span className="inline-flex items-center gap-2 rounded-full border border-lime-400/20 bg-lime-400/5 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-lime-400">
                  IA · Fitness · Nutrición
                </span>

                <h1 className="text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.5rem]">
                  <span className="bg-gradient-to-br from-white via-zinc-200 to-lime-400 bg-clip-text text-transparent">
                    El futuro del fitness es inteligente.
                  </span>{' '}
                  <span className="text-white">
                    Tu entrenamiento y nutrición, optimizados por IA.
                  </span>
                </h1>

                <p className="max-w-lg text-base leading-relaxed text-zinc-400">
                  Calorías semanales calculadas y ajustadas dinámicamente según tu nivel de actividad real.
                  Sin suposiciones — solo datos precisos y predicciones adaptativas para cada semana.
                </p>

                {/* Email field + CTA buttons */}
                <div className="max-w-md space-y-3">
                  <input
                    type="email"
                    placeholder="tu@correo.com"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-white placeholder-zinc-600 outline-none transition-colors focus:border-lime-400"
                  />
                  {/* Banner de error OAuth — solo visible si NextAuth devuelve ?error= */}
                  <Suspense fallback={null}>
                    <AuthErrorBanner />
                  </Suspense>
                  <div className="flex gap-3">
                    <Link
                      href="/onboarding"
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-lime-400 px-5 py-3 text-sm font-bold text-black transition-all duration-150 hover:bg-lime-300 active:scale-[0.97]"
                    >
                      Registrarse gratis
                      <ArrowRight size={14} />
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogin}
                      disabled={loginLoading}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-3 text-sm font-bold text-white transition-all duration-150 hover:border-zinc-500 hover:bg-zinc-800 active:scale-[0.97] disabled:opacity-60"
                    >
                      {loginLoading && <Loader2 size={13} className="animate-spin" />}
                      Iniciar Sesión
                    </button>
                  </div>
                  <p className="text-xs text-zinc-600">
                    Sin tarjeta de crédito · Plan listo en 30 segundos
                  </p>
                </div>
              </div>

              {/* Right — 3-D mock dashboard */}
              <div className="flex justify-center lg:justify-end" style={{ perspective: '1000px' }}>
                <motion.div
                  whileHover={{ rotateY: -5, rotateX: 3, scale: 1.025 }}
                  transition={{ duration: 0.4, ease: 'easeOut' }}
                  style={{ transformStyle: 'preserve-3d' }}
                  className="w-full max-w-sm"
                >
                  <DashboardMock />
                </motion.div>
              </div>
            </div>
          </motion.section>

          {/* ── Social Proof Strip ────────────────────────────────────── */}
          <motion.section
            variants={item}
            className="border-y border-zinc-800/70 bg-zinc-950 py-8"
          >
            <div className="mx-auto max-w-7xl px-6 sm:px-10">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                {[
                  {
                    icon: <Flame size={18} className="text-lime-400" />,
                    title: 'Racha Activa',
                    desc: 'La flama verde permanece encendida mientras tu constancia no falle.',
                    accent: 'lime',
                  },
                  {
                    icon: <Brain size={18} className="text-cyan-400" />,
                    title: 'IA Predictiva',
                    desc: 'Calorías sincronizadas al historial real de cada semana anterior.',
                    accent: 'cyan',
                  },
                  {
                    icon: <BarChart3 size={18} className="text-lime-400" />,
                    title: 'Optimización Constante',
                    desc: 'Algoritmos que aprenden de tu progreso y ajustan el plan automáticamente.',
                    accent: 'lime',
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="flex items-start gap-4 rounded-2xl border border-zinc-800/60 bg-zinc-900/30 p-5"
                  >
                    <div className={`mt-0.5 flex-shrink-0 rounded-xl border p-2.5
                      ${card.accent === 'lime'
                        ? 'border-lime-400/20 bg-lime-400/8'
                        : 'border-cyan-500/20 bg-cyan-500/8'}`}>
                      {card.icon}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">{card.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-500">{card.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.section>

          {/* ── Features Grid ─────────────────────────────────────────── */}
          <motion.section variants={item} className="mx-auto max-w-7xl px-6 py-20 sm:px-10">
            <div className="mb-12 text-center">
              <h2 className="text-3xl font-black sm:text-4xl">
                Herramientas de{' '}
                <span className="text-lime-400">alto rendimiento</span>
              </h2>
              <p className="mt-4 text-zinc-500">
                Todo lo que necesitas para dominar tu cuerpo y tu mente.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                {
                  icon: <Zap size={20} className="text-lime-400" />,
                  title: 'Planificación Semanal Predictiva',
                  desc: 'Justificación inteligente y corrección automática de la suma de calorías según tu nivel de actividad física real de la semana.',
                  accent: 'lime',
                },
                {
                  icon: <BarChart3 size={20} className="text-cyan-400" />,
                  title: 'Dashboard de Control Total',
                  desc: 'Pestañas ultra-claras de comidas (Desayuno, Comida, Cena) y selector decimal para registrar hidratación en litros con incrementos de 0.25 L.',
                  accent: 'cyan',
                },
                {
                  icon: <Trophy size={20} className="text-lime-400" />,
                  title: 'Sistema de Recompensas',
                  desc: 'Explosiones de confeti de neón a 60fps al completar el anillo diario al 100% y mantener encendida la flama verde de racha activa.',
                  accent: 'lime',
                },
              ].map((f) => (
                <motion.div
                  key={f.title}
                  whileHover={{ y: -5, scale: 1.01 }}
                  transition={{ duration: 0.22 }}
                  className={`group relative overflow-hidden rounded-2xl border bg-zinc-950 p-6 transition-all duration-300
                    ${f.accent === 'lime'
                      ? 'border-zinc-800 hover:border-lime-400/30 hover:shadow-[0_0_30px_rgba(163,230,53,0.08)]'
                      : 'border-zinc-800 hover:border-cyan-500/30 hover:shadow-[0_0_30px_rgba(6,182,212,0.08)]'
                    }`}
                >
                  <div className={`mb-4 inline-flex rounded-xl border p-3
                    ${f.accent === 'lime'
                      ? 'border-lime-400/20 bg-lime-400/5'
                      : 'border-cyan-500/20 bg-cyan-500/5'}`}>
                    {f.icon}
                  </div>
                  <h3 className="mb-2 text-base font-bold text-white">{f.title}</h3>
                  <p className="text-sm leading-relaxed text-zinc-500">{f.desc}</p>
                  <div className={`mt-5 inline-flex items-center gap-1.5 text-xs font-semibold
                    ${f.accent === 'lime' ? 'text-lime-400' : 'text-cyan-400'}`}>
                    Descubrir <ArrowRight size={11} />
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.section>

          {/* ══════════════════════════════════════════════════════════ */}
          {/* ── PASO 01 — Chico (izquierda) + Texto (derecha) ────────── */}
          {/* ══════════════════════════════════════════════════════════ */}
          <motion.section
            variants={item}
            className="overflow-hidden border-t border-zinc-800/50 bg-black py-14 sm:py-20 lg:py-28"
          >
            <div className="mx-auto max-w-7xl px-6 sm:px-10">
              <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-20">

                {/* Imagen atleta — slide desde la izquierda al scroll.
                    En móvil baja de altura y queda como apoyo visual secundario
                    para no provocar scroll infinito; el foco sigue siendo el form. */}
                <motion.div
                  initial={{ opacity: 0, x: -56 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ type: 'spring', stiffness: 180, damping: 26 }}
                  className="relative order-2 lg:order-1"
                >
                  {/* Foto */}
                  <div
                    className="relative h-[300px] overflow-hidden rounded-3xl sm:h-[440px] lg:h-[560px]"
                    style={{
                      maskImage: 'linear-gradient(to bottom, black 72%, transparent)',
                      WebkitMaskImage: 'linear-gradient(to bottom, black 72%, transparent)',
                    }}
                  >
                    <Image
                      src="/chico.webp"
                      alt="Atleta entrenando"
                      fill
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="object-cover object-top grayscale transition-all duration-700 hover:grayscale-0"
                    />
                    {/* Gradientes de fusión lateral */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/30 via-transparent to-transparent" />
                    <div className="pointer-events-none absolute inset-0 bg-lime-400/4 mix-blend-color" />
                  </div>

                  {/* UI card flotante — onboarding preview */}
                  <div className="absolute bottom-10 -right-4 z-10 w-52 rounded-2xl border border-zinc-700/80 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-md sm:-right-6">
                    <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                      Tu Perfil
                    </p>
                    <div className="space-y-2">
                      {[
                        { label: 'Peso', val: '78 kg' },
                        { label: 'Altura', val: '175 cm' },
                        { label: 'Meta', val: 'Definición' },
                      ].map((f) => (
                        <div
                          key={f.label}
                          className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2"
                        >
                          <span className="text-xs text-zinc-500">{f.label}</span>
                          <span className="text-xs font-semibold text-white">{f.val}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex items-center gap-2 rounded-lg bg-lime-400/10 px-3 py-2">
                      <Brain size={12} className="text-lime-400" />
                      <span className="text-[10px] font-semibold text-lime-400">Analizando con IA…</span>
                    </div>
                  </div>
                </motion.div>

                {/* Texto del paso — primero en móvil, a la derecha en escritorio */}
                <div className="order-1 space-y-6 lg:order-2 lg:pl-4">
                  <span className="block select-none text-[7rem] font-black leading-none text-white/5">
                    01
                  </span>
                  <div className="-mt-4 space-y-4">
                    <span className="inline-flex items-center gap-2 rounded-full border border-lime-400/20 bg-lime-400/5 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-lime-400">
                      Cómo funciona
                    </span>
                    <h2 className="text-3xl font-black leading-tight text-white sm:text-4xl lg:text-5xl">
                      Completa el Formulario Inteligente
                    </h2>
                    <p className="text-base leading-relaxed text-zinc-400">
                      Ingresa tu peso, altura, metas y estilo de vida. El onboarding adaptativo extrae
                      todo lo que la IA necesita para personalizar tu plan de entrenamiento y nutrición
                      de forma exacta.
                    </p>
                  </div>
                  <Link
                    href="/onboarding"
                    className="inline-flex items-center gap-2 rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-all duration-150 hover:bg-lime-300 active:scale-[0.97]"
                  >
                    Comenzar ahora
                    <ArrowRight size={14} />
                  </Link>
                </div>

              </div>
            </div>
          </motion.section>

          {/* ══════════════════════════════════════════════════════════ */}
          {/* ── PASO 02 — Texto (izquierda) + Chica (derecha) ────────── */}
          {/* ══════════════════════════════════════════════════════════ */}
          <motion.section
            variants={item}
            className="overflow-hidden bg-zinc-950 py-14 sm:py-20 lg:py-28"
          >
            <div className="mx-auto max-w-7xl px-6 sm:px-10">
              <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-20">

                {/* Texto del paso — primero en móvil y a la izquierda en escritorio */}
                <div className="order-1 space-y-6 lg:pr-4">
                  <span className="block select-none text-[7rem] font-black leading-none text-white/5">
                    02
                  </span>
                  <div className="-mt-4 space-y-4">
                    <h2 className="text-3xl font-black leading-tight text-white sm:text-4xl lg:text-5xl">
                      Generación Instantánea por IA
                    </h2>
                    <p className="text-base leading-relaxed text-zinc-400">
                      Tu plan de comidas y rutinas adaptativas se generan en segundos. Calorías, macros
                      y ejercicios calculados con precisión milimétrica para tu objetivo específico y
                      tu historial de actividad.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime-400/20 bg-lime-400/5">
                      <Zap size={15} className="text-lime-400" />
                    </div>
                    <span className="text-sm text-zinc-400">Plan listo en menos de 30 segundos</span>
                  </div>
                </div>

                {/* Imagen atleta — slide desde la derecha al scroll */}
                <motion.div
                  initial={{ opacity: 0, x: 56 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ type: 'spring', stiffness: 180, damping: 26 }}
                  className="relative order-2"
                >
                  <div
                    className="relative h-[300px] overflow-hidden rounded-3xl sm:h-[440px] lg:h-[560px]"
                    style={{
                      maskImage: 'linear-gradient(to bottom, black 72%, transparent)',
                      WebkitMaskImage: 'linear-gradient(to bottom, black 72%, transparent)',
                    }}
                  >
                    <Image
                      src="/chica.webp"
                      alt="Atleta con su plan generado"
                      fill
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="object-cover object-top grayscale transition-all duration-700 hover:grayscale-0"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-zinc-950/20 via-transparent to-transparent" />
                    <div className="pointer-events-none absolute inset-0 bg-lime-400/4 mix-blend-color" />
                  </div>

                  {/* UI card flotante — plan generado */}
                  <div className="absolute bottom-10 -left-4 z-10 w-56 rounded-2xl border border-zinc-700/80 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-md sm:-left-6">
                    <div className="mb-3 flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-lime-400" />
                      <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                        Plan Generado
                      </p>
                    </div>
                    <div className="space-y-2">
                      {[
                        { label: 'Desayuno', kcal: '480 kcal' },
                        { label: 'Comida', kcal: '720 kcal' },
                        { label: 'Cena', kcal: '647 kcal' },
                      ].map((m) => (
                        <div key={m.label} className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-1.5 rounded-full bg-lime-400/60" />
                            <span className="text-xs text-zinc-400">{m.label}</span>
                          </div>
                          <span className="text-xs font-semibold text-lime-400">{m.kcal}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 border-t border-zinc-800 pt-3 flex items-center justify-between">
                      <span className="text-xs text-zinc-600">Total</span>
                      <span className="text-xs font-black text-white">1,847 kcal</span>
                    </div>
                  </div>
                </motion.div>

              </div>
            </div>
          </motion.section>

          {/* ══════════════════════════════════════════════════════════ */}
          {/* ── PASO 03 — Celebrar logros (centrado, sin atleta) ─────── */}
          {/* ══════════════════════════════════════════════════════════ */}
          <motion.section
            variants={item}
            className="border-b border-zinc-800/50 bg-black py-20"
          >
            <div className="mx-auto max-w-4xl px-6 text-center sm:px-10">
              <span className="block select-none text-[7rem] font-black leading-none text-white/5">
                03
              </span>
              <div className="-mt-6 space-y-5">
                <div className="flex items-center justify-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-lime-400/20 bg-lime-400/5">
                    <Trophy size={18} className="text-lime-400" />
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-lime-400/20 bg-lime-400/5">
                    <Flame size={18} className="text-lime-400" />
                  </div>
                </div>
                <h2 className="text-3xl font-black text-white sm:text-4xl lg:text-5xl">
                  Celebra tus Logros Diarios
                </h2>
                <p className="mx-auto max-w-xl text-base leading-relaxed text-zinc-400">
                  Rompe récords, mantén tu racha verde encendida y desbloquea explosiones de confeti
                  de neón a 60fps al completar tu anillo de actividad al 100%.
                  Cada día cuenta.
                </p>
              </div>
            </div>
          </motion.section>

          {/* ── Final CTA ────────────────────────────────────────────── */}
          <motion.section variants={item} className="py-24">
            <div className="mx-auto max-w-3xl px-6 text-center sm:px-10">
              <h2 className="text-4xl font-black sm:text-5xl">
                ¿Listo para entrenar{' '}
                <br className="hidden sm:inline" />
                <span className="text-lime-400">de verdad?</span>
              </h2>
              <p className="mt-5 text-lg text-zinc-500">
                Únete hoy. Tu primer plan estará listo en menos de 30 segundos.
              </p>
              <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
                <Link
                  href="/onboarding"
                  className="inline-flex items-center gap-2 rounded-2xl bg-lime-400 px-8 py-4 text-base font-bold text-black transition-all duration-150 hover:bg-lime-300 active:scale-[0.97]"
                >
                  Crear mi plan gratis
                  <ArrowRight size={17} />
                </Link>
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={loginLoading}
                  className="inline-flex items-center gap-2 rounded-2xl border border-zinc-700 bg-transparent px-8 py-4 text-base font-bold text-white transition-all duration-150 hover:border-zinc-500 hover:bg-zinc-900 active:scale-[0.97] disabled:opacity-60"
                >
                  {loginLoading && <Loader2 size={15} className="animate-spin" />}
                  Ya tengo cuenta
                </button>
              </div>
            </div>
          </motion.section>

        </main>

        {/* ── Footer ───────────────────────────────────────────────────── */}
        <motion.footer
          variants={item}
          className="border-t border-zinc-800/50 bg-zinc-950 px-6 py-10 text-center sm:px-10"
        >
          <div className="mx-auto max-w-2xl">
            <div className="mb-4 flex items-center justify-center gap-2">
              <Image src="/logobg.png" alt="Training Day" width={18} height={18} preload />
              <span className="text-sm font-bold text-zinc-500">Training Day</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-600">
              Los planes de entrenamiento y nutrición son generados por Inteligencia Artificial.
              Consulta a un médico o especialista antes de realizar cambios drásticos
              en tu dieta o actividad física.
            </p>
            <p className="mt-5 text-xs text-zinc-700">
              © {new Date().getFullYear()} Training Day — Impulsado por Groq &amp; Llama
            </p>
          </div>
        </motion.footer>
      </motion.div>
    </>
  )
}
