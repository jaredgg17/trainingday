'use client';

/**
 * Avatar del header del dashboard. Al hacer click abre la pestaña de Ajustes
 * (DashboardTabs escucha el evento `td:open-settings`); así evitamos prop
 * drilling a través del límite RSC ↔ client del header.
 */
import AvatarFrame from './AvatarFrame';

interface HeaderAvatarProps {
  avatar: string | null;
  initials: string;
  name: string;
  /** Clases de gradiente del marco equipado (Reto de Descanso); null = sin marco. */
  frameGradient?: string | null;
}

export const OPEN_SETTINGS_EVENT = 'td:open-settings';

export default function HeaderAvatar({ avatar, initials, name, frameGradient }: HeaderAvatarProps) {
  return (
    <div className="group relative">
      <AvatarFrame gradientClasses={frameGradient}>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT))}
          aria-label="Ajustes"
          className={`block h-10 w-10 overflow-hidden rounded-full transition-all hover:ring-lime-400 active:scale-95 cursor-pointer ${
            frameGradient ? 'ring-1 ring-slate-950' : 'ring-2 ring-slate-800'
          }`}
        >
          {avatar ? (
            // Avatar puede ser data URL base64 (subido) o URL de Google → <img> plano.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt={name} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-slate-800 text-sm font-black text-lime-400">
              {initials}
            </span>
          )}
        </button>
      </AvatarFrame>
      {/* Tooltip */}
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-40 mt-1.5 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-200 opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100"
      >
        Ajustes
      </span>
    </div>
  );
}
