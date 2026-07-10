'use client';

import { useState } from 'react';
import { Trophy, Users } from 'lucide-react';
import LeagueView from './LeagueView';
import LeagueStandings from './LeagueStandings';
import type { LeagueData } from '@/types/dashboard';

type SubTab = 'friends' | 'standings';

const SUBTABS: { id: SubTab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { id: 'friends', label: 'Amigos', Icon: Users },
  { id: 'standings', label: 'Clasificación', Icon: Trophy },
];

interface LeagueSectionProps {
  league: LeagueData;
  myDisplayId: number | null;
}

/**
 * Tab "Liga": alterna entre el feed de amigos (Fase 4A) y la clasificación
 * semanal por XP (Fase 4B), reutilizando el patrón de tabs del panel.
 */
export default function LeagueSection({ league, myDisplayId }: LeagueSectionProps) {
  const [sub, setSub] = useState<SubTab>('friends');
  const hasPendingRequests = league.pendingRequests.length > 0;

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Secciones de la Liga"
        className="flex gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1"
      >
        {SUBTABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={sub === id}
            onClick={() => setSub(id)}
            className={`relative flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-all duration-150 ${
              sub === id ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
            {id === 'friends' && hasPendingRequests && (
              <span
                role="status"
                aria-label="Tienes solicitudes de amistad pendientes"
                className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-slate-900"
              />
            )}
          </button>
        ))}
      </div>

      {sub === 'friends' ? (
        <LeagueView league={league} myDisplayId={myDisplayId} />
      ) : (
        <LeagueStandings onGoToFriends={() => setSub('friends')} />
      )}
    </div>
  );
}
