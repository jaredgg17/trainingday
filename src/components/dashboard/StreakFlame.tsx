'use client';

import { useEffect, useState } from 'react';
import { motion, useAnimate } from 'framer-motion';
import { Flame } from 'lucide-react';

interface StreakFlameProps {
  days: number;
}

function getTodayKey(): string {
  return 'td_streak_ignited_' + new Date().toISOString().split('T')[0];
}

const PARTICLES: { id: number; x: number; y: number; size: number }[] = [
  { id: 0, x: -22, y: -54, size: 4 },
  { id: 1, x: -10, y: -63, size: 3 },
  { id: 2, x:   2, y: -60, size: 5 },
  { id: 3, x:  14, y: -57, size: 3 },
  { id: 4, x:  23, y: -48, size: 4 },
];

export default function StreakFlame({ days }: StreakFlameProps) {
  const [flameScope, animateFlame] = useAnimate();
  const [showParticles, setShowParticles] = useState(false);

  useEffect(() => {
    const el = flameScope.current;
    if (!el) return;

    const key = getTodayKey();
    const hasIgnitedToday = localStorage.getItem(key) === 'true';

    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const wait = (ms: number) =>
      new Promise<void>(r => {
        const t = setTimeout(r, ms);
        timers.push(t);
      });

    const startIdleLoop = () => {
      if (!alive) return;
      void animateFlame(
        el,
        { scale: [0.95, 1.05, 0.95], opacity: [0.85, 1, 0.85] },
        { duration: 2.4, ease: 'easeInOut', repeat: Infinity },
      );
    };

    const run = async () => {
      if (hasIgnitedToday) {
        void animateFlame(el, { scale: 1, opacity: 1 }, { duration: 0.3 });
        await wait(350);
        startIdleLoop();
        return;
      }

      localStorage.setItem(key, 'true');

      // Invisible starting state
      void animateFlame(
        el,
        { scale: 0.5, opacity: 0.5, filter: 'drop-shadow(0 0 0px transparent)' },
        { duration: 0 },
      );

      await wait(280);
      if (!alive) return;

      setShowParticles(true);

      // Explosive ignition: snap to 1.3× with intense lime glow
      await animateFlame(
        el,
        {
          scale: 1.3,
          opacity: 1,
          filter:
            'drop-shadow(0 0 18px #a3e635) drop-shadow(0 0 38px rgba(163,230,53,0.55))',
        },
        { duration: 0.16, ease: 'easeOut' },
      );

      await wait(80);
      if (!alive) return;

      // Settle back to natural size
      await animateFlame(
        el,
        { scale: 1.0, filter: 'drop-shadow(0 0 8px rgba(163,230,53,0.5))' },
        { duration: 0.32, ease: 'easeInOut' },
      );

      if (!alive) return;

      const t = setTimeout(() => { if (alive) setShowParticles(false); }, 380);
      timers.push(t);

      startIdleLoop();
    };

    void run();

    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  // animateFlame is stable — intentionally omitted from deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative inline-flex items-center gap-2.5 select-none">
      {/* Particle burst — origin aligned to flame center */}
      {showParticles && (
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-7 h-7 pointer-events-none overflow-visible">
          {PARTICLES.map((p) => (
            <motion.div
              key={p.id}
              className="absolute rounded-full bg-lime-400"
              style={{
                width: p.size,
                height: p.size,
                left: '50%',
                top: '50%',
                marginLeft: -(p.size / 2),
                marginTop: -(p.size / 2),
                boxShadow: '0 0 6px #a3e635',
              }}
              initial={{ x: 0, y: 0, opacity: 0.9, scale: 1 }}
              animate={{ x: p.x, y: p.y, opacity: 0, scale: 0.2 }}
              transition={{
                duration: 0.65,
                ease: [0.2, 0, 0.6, 1],
                delay: p.id * 0.03,
              }}
            />
          ))}
        </div>
      )}

      {/* Flame — imperatively animated via useAnimate */}
      <div ref={flameScope} style={{ opacity: 0 }}>
        <Flame
          className="w-7 h-7 text-lime-400"
          style={{ filter: 'drop-shadow(0 0 5px rgba(163,230,53,0.35))' }}
        />
      </div>

      {/* Streak count */}
      <div className="flex flex-col leading-none">
        <span
          className="text-2xl font-black tracking-wider text-lime-400 leading-none"
          style={{ textShadow: '0 0 10px rgba(163,230,53,0.45)' }}
        >
          {days}
        </span>
        <span className="text-[10px] font-bold tracking-[0.18em] text-emerald-500 uppercase mt-0.5">
          DÍAS
        </span>
      </div>
    </div>
  );
}
