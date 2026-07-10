'use client';

import { OPEN_SETTINGS_EVENT } from './HeaderAvatar';

/** Nudge sutil para que los usuarios sin nombre configurado lo añadan en Ajustes. */
export default function ProfileNudge() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT))}
      className="mt-1 text-sm font-semibold text-lime-400 transition-opacity hover:opacity-80"
    >
      Añade tu nombre en Ajustes ↗
    </button>
  );
}
