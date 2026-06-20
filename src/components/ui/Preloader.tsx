'use client'

import { useEffect, useRef, useState } from 'react'
import { useAnimate, stagger } from 'framer-motion'
import Image from 'next/image'
import { getSettings } from '@/lib/settings'

interface PreloaderProps {
  onComplete?: () => void
}

const WORD_ONE = 'TRAINING'
const WORD_TWO = 'DAY'

// Spring config: heavy mass + high stiffness + low damping = concrete slab
// hitting a rubber gym floor — fast drop, one dry snap-back, quick settle.
const CONCRETE_SPRING = {
  type: 'spring' as const,
  mass: 3,
  stiffness: 600,
  damping: 22,
}

function doubleRaf(): Promise<void> {
  return new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))
}

export default function Preloader({ onComplete }: PreloaderProps) {
  const [scope, animate] = useAnimate()
  const logoRef = useRef<HTMLDivElement>(null)
  const shockwaveRef = useRef<HTMLDivElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [textVisible, setTextVisible] = useState(false)

  // ── Audio bootstrap ──────────────────────────────────────────────────────
  useEffect(() => {
    // Respeta el toggle "Efectos de Sonido": si está apagado, sin audio.
    if (!getSettings().soundEnabled) return

    const audio = new Audio('/sounds/preloader-glitch.mp3')
    audio.volume = 0.4
    audioRef.current = audio

    // Browsers block autoplay without prior user gesture — fail silently so
    // the visual animation continues unaffected if audio is denied.
    audio.play().catch(() => {})

    return () => {
      audio.pause()
      audio.currentTime = 0
      audioRef.current = null
    }
  }, [])

  // ── Animation sequence ───────────────────────────────────────────────────
  useEffect(() => {
    let alive = true

    const run = async () => {
      const logo = logoRef.current
      const ring = shockwaveRef.current
      if (!logo || !ring) return

      // Set initial states (instant, no paint cost)
      animate(logo, { scale: 0.75, opacity: 0.3, filter: 'drop-shadow(0 0 0px transparent)' }, { duration: 0 })
      animate(ring, { scale: 1, opacity: 0 }, { duration: 0 })

      // Brief breath-in pause before the first beat
      await new Promise<void>(r => setTimeout(r, 130))

      // ── Phase 1: Double Heartbeat ──────────────────────────────────────
      // Beat 1 — up: glow expands to illuminate a large area of dark bg
      await animate(logo,
        { scale: 1.15, opacity: 1, filter: 'drop-shadow(0 0 55px rgb(6 182 212 / 0.85))' },
        { duration: 0.08 },
      )
      // Beat 1 — down: dry contraction
      await animate(logo,
        { scale: 0.9, filter: 'drop-shadow(0 0 0px transparent)' },
        { duration: 0.1 },
      )
      // Beat 2 — up (stronger, wider glow)
      await animate(logo,
        { scale: 1.15, opacity: 1, filter: 'drop-shadow(0 0 85px rgb(6 182 212))' },
        { duration: 0.08 },
      )
      // Beat 2 — partial settle before the blast
      await animate(logo,
        { scale: 0.9, filter: 'drop-shadow(0 0 0px transparent)' },
        { duration: 0.1 },
      )

      // ── Phase 2: The Blast ─────────────────────────────────────────────
      await new Promise<void>(r => setTimeout(r, 55))

      // Shockwave fires non-blocking — sweeps to screen edges and fades
      animate(ring,
        { scale: [1, 4.5], opacity: [0.65, 0] },
        { duration: 0.55, ease: [0.2, 0, 0.8, 1] },
      )

      // Logo punches out hard with a titanic white halo
      await animate(logo,
        { scale: 1.35, filter: 'drop-shadow(0 0 110px rgb(255 255 255 / 0.85))' },
        { duration: 0.12 },
      )
      // Logo de-escalates to rest
      await animate(logo,
        { scale: 1.0, filter: 'drop-shadow(0 0 0px transparent)' },
        { duration: 0.22, ease: 'easeInOut' },
      )

      // ── Phase 3: Concrete Text Drop ────────────────────────────────────
      if (!alive) return
      setTextVisible(true)

      // Wait two rAF frames so React has painted the letters to the DOM
      await doubleRaf()

      // Position letters at -100vh above their natural position
      const dropDistance = typeof window !== 'undefined' ? -window.innerHeight : -900
      animate('.preloader-letter', { y: dropDistance, opacity: 1 }, { duration: 0 })

      // One more frame so the transform is committed before the spring fires
      await doubleRaf()

      await animate(
        '.preloader-letter',
        { y: 0 },
        { ...CONCRETE_SPRING, delay: stagger(0.042) },
      )

      // ── Hold + Fade Out ────────────────────────────────────────────────
      await new Promise<void>(r => setTimeout(r, 540))
      if (!alive) return

      await animate(scope.current, { opacity: 0 }, { duration: 0.38, ease: 'easeInOut' })
      if (alive) onComplete?.()
    }

    run()
    return () => { alive = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={scope}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-zinc-950"
    >
      {/* Subtle scanline overlay — cyberpunk texture layer */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgb(6 182 212 / 0.025) 2px, rgb(6 182 212 / 0.025) 4px)',
        }}
      />

      {/* ── Logo + Shockwave ──────────────────────────────────────────── */}
      <div
        className="relative flex items-center justify-center"
        style={{ width: 'min(88vw, 60vh)', height: 'min(88vw, 60vh)' }}
      >
        {/* Shockwave ring — matches container footprint, scales to sweep screen edges */}
        <div
          ref={shockwaveRef}
          className="absolute inset-0 rounded-full border-2 border-cyan-400/35"
          style={{ opacity: 0 }}
        />

        {/* Central logo — fill parent container, framer-motion controls scale transforms */}
        <div ref={logoRef} className="relative w-full h-full" style={{ opacity: 0.3 }}>
          <Image
            src="/logobg.png"
            alt="Training Day"
            fill
            className="object-contain"
            preload
          />
        </div>
      </div>

      {/* ── Brand text — rendered only during Phase 3 ─────────────────── */}
      {textVisible && (
        <div className="mt-6 sm:mt-8 md:mt-12 flex max-w-full flex-col items-center gap-y-1 px-4 sm:gap-y-2 select-none">
          {/* TRAINING */}
          <div className="flex items-baseline gap-x-0.5 sm:gap-x-2 md:gap-x-3">
            {WORD_ONE.split('').map((ch, i) => (
              <span
                key={`w1-${i}`}
                className="preloader-letter inline-block font-black text-5xl sm:text-7xl md:text-9xl tracking-tighter text-white"
              >
                {ch}
              </span>
            ))}
          </div>

          {/* DAY — muted zinc to create brand hierarchy */}
          <div className="flex items-baseline gap-x-0.5 sm:gap-x-2 md:gap-x-3">
            {WORD_TWO.split('').map((ch, i) => (
              <span
                key={`w2-${i}`}
                className="preloader-letter inline-block font-black text-5xl sm:text-7xl md:text-9xl tracking-tighter text-zinc-400"
              >
                {ch}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
