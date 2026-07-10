'use client';

import { useRef, useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { toBlob } from 'html-to-image';
import { Share2, Download, X } from 'lucide-react';

export type AchievementType = 'day_complete' | 'pr_broken';

export interface ShareStats {
  workoutFocus: string;
  exercisesCompleted: number;
  exercisesTotal: number;
  waterLiters: number;
  mealsCompleted: number;
  mealsTotal: number;
  streakDays: number;
  prExercise?: string;
  prWeightKg?: number;
  prReps?: number;
}

/** Datos que el dashboard guarda en estado para abrir el overlay. */
export interface ShareCardData {
  achievementType: AchievementType;
  quote: string;
  stats: ShareStats;
  date: string; // ej. "29 JUN 2026"
}

interface ShareAchievementCardProps extends ShareCardData {
  onClose: () => void;
}

// Paleta en HEX. NO usar clases Tailwind de color DENTRO de la tarjeta
// capturable: Tailwind v4 emite oklch(), que html-to-image no rasteriza de
// forma fiable. Fuera de la tarjeta (overlay/botones) sí usamos Tailwind.
const SLATE_900 = '#0f172a';
const SLATE_800 = '#1e293b';
const SLATE_400 = '#94a3b8';
const SLATE_600 = '#475569';
const LIME = '#a3e635';
const CYAN = '#06b6d4';
const WHITE = '#f8fafc';

const CARD_WIDTH = 320;

/**
 * Detecta iOS (iPhone/iPad/iPod). En iOS Safari el atributo `download` de <a>
 * no guarda el archivo (abre la imagen), así que ahí ocultamos "Descargar PNG"
 * y dejamos solo "Compartir imagen" (la hoja nativa permite guardar en Fotos /
 * subir a stories). iPadOS 13+ se presenta como "Macintosh" pero es táctil.
 */
function detectIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iOSDevice = /iPad|iPhone|iPod/.test(ua);
  const iPadOS = ua.includes('Macintosh') && navigator.maxTouchPoints > 1;
  return iOSDevice || iPadOS;
}

/**
 * Una palabra de la frase: alterna lime / cyan SÓLIDOS.
 * Antes el cyan era outline (-webkit-text-stroke + fill transparente), pero
 * html-to-image rasteriza la tarjeta vía un <foreignObject> SVG y ahí el
 * text-stroke no sobrevive: las palabras cyan salían invisibles en el PNG.
 * Con color sólido se capturan siempre.
 */
function quoteWordStyle(index: number): CSSProperties {
  return {
    display: 'block',
    fontWeight: 900,
    fontSize: 44,
    lineHeight: 1,
    letterSpacing: -0.5,
    color: index % 2 === 0 ? LIME : CYAN,
  };
}

function StatChip({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        background: SLATE_800,
        borderRadius: 9999,
        padding: '6px 12px',
        fontSize: 12,
        color: SLATE_400,
      }}
    >
      <span aria-hidden>{icon}</span>
      <span style={{ color: LIME, fontWeight: 700 }}>{value}</span>
      {label && <span>{label}</span>}
    </div>
  );
}

export default function ShareAchievementCard({
  achievementType,
  quote,
  stats,
  date,
  onClose,
}: ShareAchievementCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<null | 'share' | 'download'>(null);
  // Lazy init: el componente es client-only (se monta tras una interacción),
  // así que no hay riesgo de mismatch de hidratación al leer navigator.
  const [isIOS] = useState(detectIOS);

  const isPR = achievementType === 'pr_broken';
  const badge = isPR
    ? { text: 'NUEVO PR 🏆', color: CYAN }
    : { text: 'DÍA COMPLETO', color: LIME };

  const words = quote.split(/\s+/).filter(Boolean);

  // Captura la tarjeta como PNG. toBlob (en vez de toPng + fetch(dataUrl)) evita
  // el "Load failed" que lanza fetch() sobre data: URLs en Safari/WebKit;
  // skipFonts evita el "Load failed" al embeber fuentes externas (usamos
  // system-ui). El logo (/logobg.png, mismo origen) sí se incrusta.
  async function captureBlob(): Promise<Blob | null> {
    if (!cardRef.current) return null;
    return toBlob(cardRef.current, {
      pixelRatio: 2,
      backgroundColor: SLATE_900,
      cacheBust: true,
      skipFonts: true,
    });
  }

  function downloadBlob(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `training-day-${Date.now()}.png`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleShare() {
    if (busy) return;
    setBusy('share');
    try {
      const blob = await captureBlob();
      if (!blob) throw new Error('No se pudo generar la imagen.');
      const file = new File([blob], 'training-day.png', { type: 'image/png' });

      // Web Share API (móvil + algunos desktop) — comparte el PNG directo.
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'Mi logro en Training Day' });
          return;
        } catch (err) {
          // El usuario canceló el diálogo: no es un fallo, no descargamos.
          if ((err as Error)?.name === 'AbortError') return;
          // Otro fallo del share → caemos a la descarga directa.
        }
      }

      // Sin Web Share (desktop) → descarga el PNG.
      downloadBlob(blob);
    } catch (err) {
      console.error('[ShareAchievementCard]', err);
    } finally {
      setBusy(null);
    }
  }

  // Descarga explícita del PNG (para guardarlo y subirlo a stories, etc.).
  async function handleDownload() {
    if (busy) return;
    setBusy('download');
    try {
      const blob = await captureBlob();
      if (!blob) throw new Error('No se pudo generar la imagen.');
      downloadBlob(blob);
    } catch (err) {
      console.error('[ShareAchievementCard]', err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="flex flex-col items-center gap-4"
      >
        {/* ── Tarjeta capturable (dimensiones fijas, estilos inline en HEX) ─── */}
        <div
          ref={cardRef}
          style={{
            width: CARD_WIDTH,
            background: SLATE_900,
            border: `1px solid ${SLATE_800}`,
            borderRadius: 16,
            padding: 24,
            fontFamily: 'system-ui, sans-serif',
            color: WHITE,
          }}
        >
          {/* Header: marca (logo + texto) + badge de tipo */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: 2,
                color: LIME,
              }}
            >
              {/* Plain <img> (no next/image): html-to-image incrusta el asset
                  same-origin de forma fiable; next/image añade srcset/optimización
                  que rompe la captura. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logobg.png" alt="Training Day" width={20} height={20} style={{ display: 'block' }} />
              TRAINING DAY
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: 1,
                color: badge.color,
                background: `${badge.color}1a`, // ~10% alpha
                borderRadius: 9999,
                padding: '4px 10px',
              }}
            >
              {badge.text}
            </span>
          </div>

          {/* Frase motivacional — palabras alternas sólido/outline */}
          <div style={{ marginTop: 24, marginBottom: 4 }}>
            {words.map((word, i) => (
              <span key={i} style={quoteWordStyle(i)}>
                {word}
              </span>
            ))}
          </div>

          {/* Divider */}
          <div style={{ margin: '20px 0', height: 1, background: SLATE_800 }} />

          {/* Contexto: enfoque del día / ejercicio del PR */}
          {isPR ? (
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: SLATE_400 }}>
                {stats.prExercise}
              </div>
              {stats.prWeightKg != null && (
                <div style={{ marginTop: 2, fontSize: 22, fontWeight: 900, color: CYAN }}>
                  {stats.prWeightKg} kg × {stats.prReps} reps
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 14, color: SLATE_400 }}>{stats.workoutFocus}</div>
          )}

          {/* Stat chips */}
          <div
            style={{
              marginTop: 14,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 8,
            }}
          >
            {!isPR && (
              <StatChip
                icon="✓"
                label="ejercicios"
                value={`${stats.exercisesCompleted}/${stats.exercisesTotal}`}
              />
            )}
            <StatChip icon="💧" label="" value={`${stats.waterLiters.toFixed(1)}L`} />
            {!isPR && (
              <StatChip
                icon="🍽"
                label="comidas"
                value={`${stats.mealsCompleted}/${stats.mealsTotal}`}
              />
            )}
            <StatChip icon="🔥" label="días" value={String(stats.streakDays)} />
          </div>

          {/* Divider + fecha */}
          <div style={{ margin: '20px 0 14px', height: 1, background: SLATE_800 }} />
          <div style={{ textAlign: 'center', fontSize: 12, color: SLATE_600, letterSpacing: 1 }}>
            {date}
          </div>
        </div>

        {/* ── Botones de acción (fuera del ref capturable) ─────────────────── */}
        <div className="flex w-full max-w-[320px] flex-col gap-3">
          <button
            type="button"
            onClick={handleShare}
            disabled={busy !== null}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime-400 px-6 py-3 text-sm font-black text-slate-950 transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
          >
            <Share2 size={16} />
            {busy === 'share' ? 'Generando…' : 'Compartir imagen'}
          </button>
          <div className="flex items-center gap-3">
            {/* En iOS el atributo download no guarda el PNG → ocultamos esta
                opción y dejamos solo Compartir (la hoja nativa permite guardar). */}
            {!isIOS && (
              <button
                type="button"
                onClick={handleDownload}
                disabled={busy !== null}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 px-6 py-3 text-sm font-semibold text-slate-300 transition-colors hover:text-white disabled:opacity-60"
              >
                <Download size={16} />
                {busy === 'download' ? 'Generando…' : 'Descargar PNG'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`flex items-center justify-center gap-2 rounded-xl border border-slate-700 py-3 text-sm font-semibold text-slate-400 transition-colors hover:text-white ${
                isIOS ? 'flex-1 px-6' : 'px-5'
              }`}
            >
              <X size={16} />
              Cerrar
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
