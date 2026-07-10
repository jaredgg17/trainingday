'use client';

import { useState, useTransition } from 'react';
import { Check, Copy, Send, Share2, UserPlus, Users } from 'lucide-react';
import StreakFlame from './StreakFlame';
import {
  respondToFriendRequest,
  sendFriendRequestByCode,
  sendReaction,
  // Alias: es una Server Action, no un hook (el prefijo `use` confunde a eslint).
  useStreakFreeze as consumeStreakFreeze,
} from '@/app/dashboard/league-actions';
import type { Friend, FriendRequest, LeagueData, LeagueEmoji } from '@/types/dashboard';

const LEAGUE_EMOJIS: LeagueEmoji[] = ['🔥', '💪', '⚡'];

const SHARE_TEXT = (url: string) =>
  `¡Ey! Te reto a competir conmigo en Training Day para ver quién mantiene la racha esta semana. Únete a mi liga: ${url}`;

interface LeagueViewProps {
  league: LeagueData;
  myDisplayId: number | null;
}

function FriendAvatar({ avatar, name }: { avatar: string | null; name: string }) {
  return (
    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full ring-2 ring-slate-800">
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

/** Texto dinámico del feed según el estado del amigo hoy. */
function feedText(friend: Friend): string {
  if (friend.trainedToday) return `${friend.name} rompió ${friend.todayFocus ?? 'su rutina'} hoy 🔥`;
  if (friend.isRestDay) return `${friend.name} descansa hoy`;
  return `${friend.name} aún no entrena hoy`;
}

export default function LeagueView({ league, myDisplayId }: LeagueViewProps) {
  const [isPending, startTransition] = useTransition();

  // ── Reacciones (optimista: deshabilita el emoji al enviarlo) ─────────────
  const [sentExtra, setSentExtra] = useState<Record<string, LeagueEmoji[]>>({});

  function handleReaction(friend: Friend, emoji: LeagueEmoji) {
    setSentExtra((prev) => ({
      ...prev,
      [friend.userId]: [...(prev[friend.userId] ?? []), emoji],
    }));
    startTransition(async () => {
      const res = await sendReaction(friend.userId, emoji);
      if (!res.success) {
        // Revertir el optimismo: el botón vuelve a quedar disponible.
        setSentExtra((prev) => ({
          ...prev,
          [friend.userId]: (prev[friend.userId] ?? []).filter((e) => e !== emoji),
        }));
      }
    });
  }

  function alreadySent(friend: Friend, emoji: LeagueEmoji): boolean {
    return (
      friend.reactionsSentToday.includes(emoji) ||
      (sentExtra[friend.userId] ?? []).includes(emoji)
    );
  }

  // ── Agregar por código ────────────────────────────────────────────────────
  const [codeInput, setCodeInput] = useState('');
  const [requestMsg, setRequestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleCopyCode() {
    if (myDisplayId == null) return;
    try {
      await navigator.clipboard.writeText(`#${myDisplayId}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // El navegador puede bloquear el portapapeles sin gesto/permiso: lo ignoramos.
    }
  }

  function handleSendRequest() {
    const code = parseInt(codeInput, 10);
    setRequestMsg(null);
    startTransition(async () => {
      const res = await sendFriendRequestByCode(code);
      if (res.success) {
        setCodeInput('');
        setRequestMsg({ ok: true, text: 'Solicitud enviada. 💪' });
      } else {
        setRequestMsg({ ok: false, text: res.error ?? 'No se pudo enviar la solicitud.' });
      }
    });
  }

  // ── Solicitudes pendientes ────────────────────────────────────────────────
  const [respondedIds, setRespondedIds] = useState<string[]>([]);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const visibleRequests = league.pendingRequests.filter(
    (r) => !respondedIds.includes(r.friendshipId)
  );

  function handleRespond(request: FriendRequest, accept: boolean) {
    setRequestsError(null);
    setRespondedIds((prev) => [...prev, request.friendshipId]);
    startTransition(async () => {
      const res = await respondToFriendRequest(request.friendshipId, accept);
      if (!res.success) {
        // Revertir el optimismo: la solicitud reaparece con el error visible.
        setRespondedIds((prev) => prev.filter((id) => id !== request.friendshipId));
        setRequestsError(res.error ?? 'No se pudo responder la solicitud.');
      }
    });
  }

  // ── Invitar por link ──────────────────────────────────────────────────────
  const [shareToast, setShareToast] = useState(false);

  async function handleInvite() {
    if (myDisplayId == null) return;
    const url = `${window.location.origin}/invite/${myDisplayId}`;
    const text = SHARE_TEXT(url);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // Cancelado o no permitido → caemos al portapapeles.
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShareToast(true);
      setTimeout(() => setShareToast(false), 2200);
    } catch {
      // Sin portapapeles disponible: no hay más fallback razonable.
    }
  }

  // ── Amuleto de racha ──────────────────────────────────────────────────────
  const [freezeConfirm, setFreezeConfirm] = useState(false);
  const [freezeMsg, setFreezeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // `freezeUsed` solo bloquea el botón hasta que lleguen las props revalidadas;
  // la cantidad SIEMPRE viene del servidor (la action ya revalida /dashboard).
  const [freezeUsed, setFreezeUsed] = useState(false);
  const freezeQuantity = league.freezeQuantity;

  function handleUseFreeze() {
    setFreezeConfirm(false);
    startTransition(async () => {
      const res = await consumeStreakFreeze();
      if (res.success) {
        setFreezeUsed(true);
        setFreezeMsg({ ok: true, text: 'Amuleto aplicado. Tu racha está protegida hoy. 🧊' });
      } else {
        setFreezeMsg({ ok: false, text: res.error ?? 'No se pudo usar el amuleto.' });
      }
    });
  }

  const validCode = /^\d{6}$/.test(codeInput.trim());

  return (
    <div className="space-y-5">
      {/* ── Reacciones recibidas hoy ─────────────────────────────────────── */}
      {league.reactionsToday.length > 0 && (
        <div className="flex items-center gap-3 rounded-2xl border border-lime-400/25 bg-lime-400/10 px-4 py-3">
          <span className="text-xl" aria-hidden="true">
            {[...new Set(league.reactionsToday.map((r) => r.emoji))].join(' ')}
          </span>
          <p className="text-sm font-semibold text-lime-300">
            {new Set(league.reactionsToday.map((r) => r.fromName)).size === 1
              ? `${league.reactionsToday[0].fromName} te mandó ánimo hoy`
              : `${new Set(league.reactionsToday.map((r) => r.fromName)).size} amigos te mandaron ánimo hoy`}
          </p>
        </div>
      )}

      {/* ── Amuleto de racha ─────────────────────────────────────────────── */}
      {(freezeQuantity > 0 || league.freezeAppliedToday || freezeUsed || freezeMsg) && (
        <div className="rounded-2xl border border-cyan-500/25 bg-slate-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-white">🧊 Amuleto de racha</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {league.freezeAppliedToday || freezeUsed
                  ? 'Amuleto aplicado hoy: tu racha no se rompe aunque no registres actividad.'
                  : 'Consume uno para proteger tu racha un día sin actividad.'}
              </p>
            </div>
            {!league.freezeAppliedToday && !freezeUsed && freezeQuantity > 0 && (
              freezeConfirm ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-300">
                    ¿Seguro? Se consumirá 1 amuleto y tu racha no se romperá hoy.
                  </span>
                  <button
                    type="button"
                    onClick={handleUseFreeze}
                    disabled={isPending}
                    className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-black transition-colors hover:bg-cyan-400 disabled:opacity-50"
                  >
                    Sí, usarlo
                  </button>
                  <button
                    type="button"
                    onClick={() => setFreezeConfirm(false)}
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-700"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFreezeMsg(null);
                    setFreezeConfirm(true);
                  }}
                  disabled={league.hasActivityToday}
                  className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-bold text-cyan-400 transition-colors hover:bg-cyan-500/20 disabled:opacity-50"
                >
                  🧊 Usar amuleto (te quedan {freezeQuantity})
                </button>
              )
            )}
          </div>
          {league.hasActivityToday && !league.freezeAppliedToday && !freezeUsed && (
            <p className="mt-2 text-xs text-slate-500">
              Ya tienes actividad hoy, no necesitas el amuleto.
            </p>
          )}
          {freezeMsg && (
            <p className={`mt-2 text-xs font-semibold ${freezeMsg.ok ? 'text-lime-400' : 'text-rose-400'}`}>
              {freezeMsg.text}
            </p>
          )}
        </div>
      )}

      {/* ── Feed de amigos ───────────────────────────────────────────────── */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-black text-white">
            <Users size={18} className="text-lime-400" aria-hidden="true" />
            Tu Liga
          </h2>
          <button
            type="button"
            onClick={handleInvite}
            disabled={myDisplayId == null}
            className="flex items-center gap-1.5 rounded-xl bg-lime-400 px-3 py-2 text-xs font-bold text-black transition-colors hover:bg-lime-300 disabled:opacity-50"
          >
            <Share2 size={14} aria-hidden="true" />
            Invitar amigo a mi Liga
          </button>
        </div>

        {shareToast && (
          <p className="mb-3 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-lime-400">
            Link de invitación copiado. ¡Mándaselo a tu amigo!
          </p>
        )}

        {league.friends.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 px-4 py-8 text-center">
            <p className="text-sm font-semibold text-slate-300">Tu Liga está vacía.</p>
            <p className="mt-1 text-xs text-slate-500">
              Invita a un amigo con tu link o comparte tu código para empezar a competir.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {league.friends.map((friend) => (
              <li key={friend.userId} className="flex items-center gap-3 py-3">
                <FriendAvatar avatar={friend.avatar} name={friend.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{friend.name}</p>
                  <p className="truncate text-xs text-slate-400">{feedText(friend)}</p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {LEAGUE_EMOJIS.map((emoji) => {
                      const sent = alreadySent(friend, emoji);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleReaction(friend, emoji)}
                          disabled={sent}
                          aria-label={`Mandar ${emoji} a ${friend.name}`}
                          className={`rounded-lg px-2 py-1 text-sm transition-all ${
                            sent
                              ? 'bg-lime-400/15 opacity-60'
                              : 'bg-slate-800 hover:bg-slate-700 active:scale-90'
                          }`}
                        >
                          {emoji}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="shrink-0 scale-75 origin-right">
                  <StreakFlame days={friend.streak} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Solicitudes pendientes ───────────────────────────────────────── */}
      {visibleRequests.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <h2 className="mb-3 text-base font-black text-white">Solicitudes pendientes</h2>
          {requestsError && (
            <p className="mb-2 text-xs font-semibold text-rose-400">{requestsError}</p>
          )}
          <ul className="divide-y divide-slate-800">
            {visibleRequests.map((request) => (
              <li key={request.friendshipId} className="flex items-center gap-3 py-3">
                <FriendAvatar avatar={request.fromAvatar} name={request.fromName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{request.fromName}</p>
                  {request.fromDisplayId != null && (
                    <p className="text-xs text-slate-500">#{request.fromDisplayId}</p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => handleRespond(request, true)}
                    disabled={isPending}
                    className="rounded-xl bg-lime-400 px-3 py-1.5 text-xs font-bold text-black transition-colors hover:bg-lime-300 disabled:opacity-50"
                  >
                    Aceptar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespond(request, false)}
                    disabled={isPending}
                    className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-700 disabled:opacity-50"
                  >
                    Rechazar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Agregar amigo por código ─────────────────────────────────────── */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <h2 className="mb-1 flex items-center gap-2 text-base font-black text-white">
          <UserPlus size={18} className="text-cyan-500" aria-hidden="true" />
          Agregar amigo
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Comparte tu código o escribe el de un amigo para mandarle una solicitud.
        </p>

        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-slate-800 px-4 py-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Tu código
            </p>
            <p className="font-mono text-2xl font-black tracking-widest text-lime-400">
              #{myDisplayId ?? '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyCode}
            disabled={myDisplayId == null}
            className="flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-600 disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check size={14} className="text-lime-400" aria-hidden="true" /> Copiado
              </>
            ) : (
              <>
                <Copy size={14} aria-hidden="true" /> Copiar
              </>
            )}
          </button>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ''))}
            placeholder="Código de tu amigo (6 dígitos)"
            aria-label="Código de tu amigo"
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-slate-500 focus:border-lime-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSendRequest}
            disabled={!validCode || isPending}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-bold text-black transition-colors hover:bg-lime-300 disabled:opacity-40"
          >
            <Send size={14} aria-hidden="true" />
            Enviar solicitud
          </button>
        </div>
        {requestMsg && (
          <p
            className={`mt-2 text-xs font-semibold ${requestMsg.ok ? 'text-lime-400' : 'text-rose-400'}`}
          >
            {requestMsg.text}
          </p>
        )}
      </section>
    </div>
  );
}
