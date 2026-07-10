'use client';

import { useEffect, useState } from 'react';
import { Trophy, Timer, TrendingUp, Circle, Info } from 'lucide-react';
import { getMondayOf } from '@/lib/contracts';
import { getLeagueStandings, getTopGuidance } from '@/app/dashboard/league-actions';
import FairPlayInfoModal from './FairPlayInfoModal';
import type { LeagueStanding, TopGuidance } from '@/types/dashboard';

/** Clave de localStorage: reglas de Liga ya vistas (auto-abrir una sola vez). */
const SEEN_FAIR_PLAY_KEY = 'td_seen_fair_play_info';

// Medallas para el podio (posiciones 1-3), a la izquierda del rango numérico.
const MEDALS = ['🥇', '🥈', '🥉'];

/** Fin de la semana en ms: lunes 00:00 de esta semana + 7 días (= dom 23:59). */
function weekEndMs(): number {
  const monday = getMondayOf(new Date());
  monday.setDate(monday.getDate() + 7);
  return monday.getTime();
}

/** "2d 14h" · "14h 03m" · "45m". */
function formatRemaining(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}m`;
  return `${mins}m`;
}

function Avatar({ avatar, name }: { avatar: string | null; name: string }) {
  return (
    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full ring-2 ring-slate-800">
      {avatar ? (
        // Puede ser data URL base64 (subido) o URL de Google → <img> plano.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-slate-800 text-sm font-black text-lime-400">
          {(name.charAt(0) || '?').toUpperCase()}
        </span>
      )}
    </div>
  );
}

/**
 * Banner de acción sobre la clasificación: le dice al usuario qué hacer HOY para
 * llegar al 1er lugar (o para no perderlo). Solo se renderiza cuando hay liga.
 */
function GuidanceBanner({ g }: { g: TopGuidance }) {
  const leading = g.myRank === 1;
  const accent = leading ? 'text-lime-400' : 'text-cyan-400';

  return (
    <div
      className={`mb-4 rounded-xl border p-4 ${
        leading ? 'border-lime-400/40 bg-lime-400/10' : 'border-cyan-500/40 bg-cyan-500/10'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {leading ? (
          <Trophy size={18} className="mt-0.5 shrink-0 text-lime-400" aria-hidden="true" />
        ) : (
          <TrendingUp size={18} className="mt-0.5 shrink-0 text-cyan-400" aria-hidden="true" />
        )}
        <div className="min-w-0">
          {leading ? (
            <>
              <p className="text-sm font-black text-white">🏆 Vas liderando tu Liga</p>
              {g.marginOverSecond !== null && (
                <p className="mt-0.5 text-xs text-slate-300">
                  Ventaja de <span className="font-bold text-lime-400">{g.marginOverSecond} XP</span>{' '}
                  sobre el 2º lugar.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm font-black text-white">
              Te faltan <span className={accent}>{g.xpToTakeLead} XP</span> para alcanzar a{' '}
              {g.leaderName}
            </p>
          )}
        </div>
      </div>

      {g.pendingToday.length === 0 ? (
        <p className="mt-3 text-xs font-semibold text-slate-300">
          Ya hiciste todo lo posible por hoy 💪 — vuelve mañana a sumar más
        </p>
      ) : (
        <>
          <p className="mt-3 mb-2 text-xs font-semibold text-slate-400">
            {leading ? 'Para mantenerte arriba hoy:' : 'Consíguelos hoy:'}
          </p>
          <ul className="space-y-1.5">
            {g.pendingToday.map((item) => {
              const auto = item.type === 'streak_bonus';
              return (
                <li key={item.type} className="flex items-center gap-2 text-sm">
                  <Circle size={13} className={`shrink-0 ${accent} opacity-70`} aria-hidden="true" />
                  <span className={`min-w-0 flex-1 ${auto ? 'text-slate-400' : 'text-slate-200'}`}>
                    {item.label}
                    {auto && <span className="ml-1 text-[11px] text-slate-500">(automático)</span>}
                  </span>
                  <span className={`shrink-0 text-xs font-bold tabular-nums ${accent}`}>
                    +{item.xpAmount} XP
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

export default function LeagueStandings({ onGoToFriends }: { onGoToFriends: () => void }) {
  const [standings, setStandings] = useState<LeagueStanding[] | null>(null);
  const [guidance, setGuidance] = useState<TopGuidance | null>(null);
  const [failed, setFailed] = useState(false);
  const [remaining, setRemaining] = useState('');
  const [showFairPlay, setShowFairPlay] = useState(false);

  // Auto-abre las Reglas de Liga una sola vez por dispositivo. Es una
  // simplificación válida para v1 (no sincroniza entre dispositivos); si más
  // adelante se quiere persistencia real, se movería a una columna en users.
  // Solo puede correr en cliente (localStorage), por eso vive en un efecto.
  useEffect(() => {
    const autoOpenOnce = () => {
      try {
        if (localStorage.getItem(SEEN_FAIR_PLAY_KEY)) return;
        localStorage.setItem(SEEN_FAIR_PLAY_KEY, '1');
        setShowFairPlay(true);
      } catch {
        // Almacenamiento bloqueado (incógnito): el ícono (i) sigue disponible.
      }
    };
    autoOpenOnce();
  }, []);

  // Carga la clasificación al abrir la sub-tab (Server Action, no cron).
  // La guía es best-effort: si falla, la tabla se muestra igual sin banner.
  useEffect(() => {
    let active = true;
    getLeagueStandings()
      .then((data) => active && setStandings(data))
      .catch(() => active && setFailed(true));
    getTopGuidance()
      .then((data) => active && setGuidance(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Timer en cliente: se recalcula cada minuto y se reinicia solo el lunes.
  useEffect(() => {
    const tick = () => setRemaining(formatRemaining(weekEndMs() - Date.now()));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  const loading = standings === null && !failed;
  // Solo estoy yo en la lista → todavía no tengo amigos con quién competir.
  const isEmpty = standings !== null && standings.length <= 1;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h2 className="flex items-center gap-2 text-base font-black text-white">
            <Trophy size={18} className="text-lime-400" aria-hidden="true" />
            Tu Liga
          </h2>
          <button
            type="button"
            onClick={() => setShowFairPlay(true)}
            aria-label="Ver las reglas de la Liga"
            className="flex h-6 w-6 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-800 hover:text-cyan-400"
          >
            <Info size={15} aria-hidden="true" />
          </button>
        </div>
        <span className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300">
          <Timer size={13} className="text-cyan-400" aria-hidden="true" />
          Termina en {remaining}
        </span>
      </div>

      <FairPlayInfoModal open={showFairPlay} onClose={() => setShowFairPlay(false)} />

      {failed ? (
        <p className="rounded-xl border border-dashed border-slate-700 px-4 py-8 text-center text-sm text-slate-400">
          No se pudo cargar la clasificación. Intenta de nuevo.
        </p>
      ) : loading ? (
        <ul className="space-y-1" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2.5">
              <div className="h-4 w-6 animate-pulse rounded bg-slate-800" />
              <div className="h-10 w-10 animate-pulse rounded-full bg-slate-800" />
              <div className="h-4 flex-1 animate-pulse rounded bg-slate-800" />
              <div className="h-4 w-12 animate-pulse rounded bg-slate-800" />
            </li>
          ))}
        </ul>
      ) : isEmpty ? (
        <div className="rounded-xl border border-dashed border-slate-700 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-slate-300">Aún no compites con nadie.</p>
          <p className="mt-1 text-xs text-slate-500">
            Agrega amigos para ver quién acumula más XP esta semana.
          </p>
          <button
            type="button"
            onClick={onGoToFriends}
            className="mt-4 inline-block rounded-xl bg-lime-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-lime-300"
          >
            Ir a Amigos
          </button>
        </div>
      ) : (
        <>
          {guidance && <GuidanceBanner g={guidance} />}
          <ul className="space-y-1">
            {standings!.map((s, i) => {
              const rank = i + 1;
              const medal = MEDALS[i];
              return (
                <li
                  key={s.userId}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
                    s.isCurrentUser ? 'border-lime-400/40 bg-lime-400/10' : 'border-transparent'
                  }`}
                >
                  <div className="flex w-11 shrink-0 items-center justify-end gap-1">
                    {medal && (
                      <span className="text-lg leading-none" aria-hidden="true">
                        {medal}
                      </span>
                    )}
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        medal ? 'text-white' : 'text-slate-500'
                      }`}
                    >
                      {rank}
                    </span>
                  </div>
                  <Avatar avatar={s.avatarUrl} name={s.name} />
                  <p className="min-w-0 flex-1 truncate text-sm font-bold text-white">
                    {s.name}
                    {s.isCurrentUser && (
                      <span className="ml-1.5 text-xs font-semibold text-lime-400">(tú)</span>
                    )}
                  </p>
                  <span className="shrink-0 font-bold tabular-nums text-lime-400">
                    {s.weeklyXp} XP
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
