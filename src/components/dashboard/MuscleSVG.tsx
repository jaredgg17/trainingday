'use client';

import { motion } from 'framer-motion';

/**
 * Mapa de calor muscular en SVG (vista frontal + dorsal).
 *
 * - `todayMuscles`: IDs de músculo entrenados HOY → brillan en cyan, opacidad alta.
 * - `weekMuscles`: IDs entrenados en otros días completados de la semana →
 *   color lime tenue, opacidad baja. Si un músculo está en ambos, manda HOY.
 *
 * Los IDs de cada path/figura coinciden con los del diccionario en `muscle-map.ts`.
 */

const SLATE_800 = '#1e293b';
const SLATE_700 = '#334155';
const CYAN_500 = '#06b6d4';
const LIME_400 = '#a3e635';

interface MuscleSVGProps {
  todayMuscles: string[];
  weekMuscles: string[];
}

function useMuscleState(todaySet: Set<string>, weekSet: Set<string>) {
  return (id: string) => {
    const isToday = todaySet.has(id);
    const isWeek = !isToday && weekSet.has(id);
    const active = isToday || isWeek;
    const color = isToday ? CYAN_500 : LIME_400;
    return {
      initial: false as const,
      animate: {
        fill: active ? color : SLATE_800,
        opacity: isWeek ? 0.45 : 1,
      },
      transition: { duration: 0.6, ease: 'easeOut' as const },
      stroke: SLATE_700,
      strokeWidth: 1,
      style: isToday ? { filter: `drop-shadow(0 0 5px ${CYAN_500})` } : undefined,
    };
  };
}

export default function MuscleSVG({ todayMuscles, weekMuscles }: MuscleSVGProps) {
  const todaySet = new Set(todayMuscles);
  const weekSet = new Set(weekMuscles);
  const m = useMuscleState(todaySet, weekSet);

  // Atajo: figura muscular animada (ellipse o rect según la región).
  const Ellipse = (id: string, props: { cx: number; cy: number; rx: number; ry: number }) => (
    <motion.ellipse id={id} {...m(id)} {...props} />
  );
  const Rect = (id: string, props: { x: number; y: number; width: number; height: number; rx: number }) => (
    <motion.rect id={id} {...m(id)} {...props} />
  );

  return (
    <div className="grid grid-cols-2 gap-3">
      {/* ─────────── Vista frontal ─────────── */}
      <figure className="flex flex-col items-center gap-1.5">
        <svg viewBox="0 0 160 360" className="w-full max-w-[150px]" role="img" aria-label="Vista frontal del cuerpo">
          {/* Estructura no muscular (cabeza, cuello, antebrazos, espinillas, pelvis) */}
          <g fill={SLATE_800} stroke={SLATE_700} strokeWidth={1}>
            <circle cx={80} cy={24} r={16} />
            <rect x={72} y={37} width={16} height={12} rx={4} />
            <ellipse cx={34} cy={124} rx={7} ry={20} />
            <ellipse cx={126} cy={124} rx={7} ry={20} />
            <rect x={64} y={140} width={32} height={18} rx={6} />
            <ellipse cx={70} cy={252} rx={9} ry={32} />
            <ellipse cx={90} cy={252} rx={9} ry={32} />
          </g>

          {/* Músculos frontales */}
          {Ellipse('shoulder-left', { cx: 48, cy: 62, rx: 14, ry: 11 })}
          {Ellipse('shoulder-right', { cx: 112, cy: 62, rx: 14, ry: 11 })}
          {Ellipse('chest-left', { cx: 66, cy: 80, rx: 14, ry: 12 })}
          {Ellipse('chest-right', { cx: 94, cy: 80, rx: 14, ry: 12 })}
          {Ellipse('bicep-left', { cx: 40, cy: 95, rx: 8, ry: 17 })}
          {Ellipse('bicep-right', { cx: 120, cy: 95, rx: 8, ry: 17 })}
          {Ellipse('oblique-left', { cx: 62, cy: 120, rx: 6, ry: 16 })}
          {Ellipse('oblique-right', { cx: 98, cy: 120, rx: 6, ry: 16 })}
          {Rect('abs', { x: 68, y: 96, width: 24, height: 44, rx: 6 })}
          {Ellipse('quad-left', { cx: 71, cy: 190, rx: 12, ry: 32 })}
          {Ellipse('quad-right', { cx: 89, cy: 190, rx: 12, ry: 32 })}
        </svg>
        <figcaption className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Frente
        </figcaption>
      </figure>

      {/* ─────────── Vista dorsal ─────────── */}
      <figure className="flex flex-col items-center gap-1.5">
        <svg viewBox="0 0 160 360" className="w-full max-w-[150px]" role="img" aria-label="Vista dorsal del cuerpo">
          <g fill={SLATE_800} stroke={SLATE_700} strokeWidth={1}>
            <circle cx={80} cy={24} r={16} />
            <ellipse cx={34} cy={124} rx={7} ry={20} />
            <ellipse cx={126} cy={124} rx={7} ry={20} />
          </g>

          {/* Músculos dorsales */}
          {Ellipse('trap-left', { cx: 68, cy: 56, rx: 13, ry: 11 })}
          {Ellipse('trap-right', { cx: 92, cy: 56, rx: 13, ry: 11 })}
          {Ellipse('back-upper-left', { cx: 66, cy: 86, rx: 13, ry: 15 })}
          {Ellipse('back-upper-right', { cx: 94, cy: 86, rx: 13, ry: 15 })}
          {Ellipse('tricep-left', { cx: 40, cy: 95, rx: 8, ry: 17 })}
          {Ellipse('tricep-right', { cx: 120, cy: 95, rx: 8, ry: 17 })}
          {Ellipse('back-lower-left', { cx: 69, cy: 120, rx: 11, ry: 14 })}
          {Ellipse('back-lower-right', { cx: 91, cy: 120, rx: 11, ry: 14 })}
          {Ellipse('glute-left', { cx: 70, cy: 160, rx: 13, ry: 13 })}
          {Ellipse('glute-right', { cx: 90, cy: 160, rx: 13, ry: 13 })}
          {Ellipse('hamstring-left', { cx: 71, cy: 205, rx: 12, ry: 30 })}
          {Ellipse('hamstring-right', { cx: 89, cy: 205, rx: 12, ry: 30 })}
          {Ellipse('calf-left', { cx: 71, cy: 268, rx: 9, ry: 26 })}
          {Ellipse('calf-right', { cx: 89, cy: 268, rx: 9, ry: 26 })}
        </svg>
        <figcaption className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Espalda
        </figcaption>
      </figure>
    </div>
  );
}
