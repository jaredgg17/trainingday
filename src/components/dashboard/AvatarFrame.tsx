import type { ReactNode } from 'react';

/**
 * Anillo de gradiente alrededor de un avatar (marco de perfil cosmético).
 * Si `gradientClasses` es null/undefined, renderiza el avatar sin cambios.
 *
 * NOTA PARA LA FASE 4C: el borde animado de Top 3 (`TopRankBorder`) debe REUSAR
 * este mismo componente en vez de crear uno paralelo — solo pásale un gradiente
 * distinto según el rango (ej. oro/plata/bronce). No dupliques el wrapper.
 *
 * Las clases de gradiente vienen de la BD (profile_frames.gradient_classes), así
 * que están en la safelist `@source inline(...)` de globals.css para que Tailwind
 * las genere pese a no aparecer literalmente en el JSX.
 */
interface AvatarFrameProps {
  gradientClasses?: string | null;
  children: ReactNode;
  className?: string;
}

export default function AvatarFrame({ gradientClasses, children, className = '' }: AvatarFrameProps) {
  if (!gradientClasses) return <>{children}</>;
  return (
    <div className={`rounded-full bg-gradient-to-tr p-[2px] ${gradientClasses} ${className}`}>
      {children}
    </div>
  );
}
