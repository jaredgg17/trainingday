import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/rate-limit';

/**
 * Protección de rutas (Next.js 16: el antiguo `middleware` se renombró a `proxy`,
 * corre en runtime Node.js). Hace una verificación optimista de la sesión de
 * NextAuth (decodifica/verifica el JWT, sin tocar la BD):
 *
 *  - Páginas privadas (/dashboard, /onboarding): redirige a `/` si no hay sesión.
 *  - APIs privadas (/api/onboarding, /api/recalculate, /api/swap-meal, /api/chat):
 *    responde 401 sin sesión, evitando llegar al handler y gastar cuota de Groq.
 *
 * NO sustituye la autorización real: cada route handler vuelve a validar la
 * sesión con `auth()` (defensa en profundidad). Las rutas públicas de auth
 * (/api/auth/*, incluido /api/auth/register) quedan fuera del `matcher`.
 */

// Nota: /onboarding NO se protege aquí — su paso 0 es el registro (público) y la
// propia página gestiona su estado (muestra registro sin sesión, o redirige al
// dashboard si ya hay perfil). La API /api/onboarding sí está protegida.
// /invite/[code] y /api/invite/set-cookie son públicos a propósito (sin exigir
// sesión): la landing de invitación la abre gente sin cuenta. /invite pasa por
// el matcher SOLO para aplicarle rate limit por IP, nunca se redirige.
const PROTECTED_PAGES = ['/dashboard'];
const PROTECTED_API = [
  '/api/onboarding',
  '/api/recalculate',
  '/api/swap-meal',
  '/api/chat',
  '/api/account',
  '/api/push',
];

function matches(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export default auth((req) => {
  const { nextUrl } = req;
  const { pathname } = nextUrl;
  const isLoggedIn = Boolean(req.auth?.user?.id);

  // Landing de invitación: pública, pero con rate limit por IP. El display_id
  // de 6 dígitos es enumerable y la página expone nombre/avatar/racha; 30/min
  // sobra para uso legítimo y frena el scraping masivo.
  if (pathname.startsWith('/invite')) {
    return enforceRateLimit(req, 'invite-page', { limit: 30, windowMs: 60_000 }) ?? NextResponse.next();
  }

  if (isLoggedIn) return NextResponse.next();

  if (matches(pathname, PROTECTED_API)) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  if (matches(pathname, PROTECTED_PAGES)) {
    return NextResponse.redirect(new URL('/', nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/invite/:path*',
    '/api/onboarding/:path*',
    '/api/recalculate/:path*',
    '/api/swap-meal/:path*',
    '/api/chat/:path*',
    '/api/account/:path*',
    '/api/push/:path*',
  ],
};
