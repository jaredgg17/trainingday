import { auth } from '@/auth';
import { NextResponse } from 'next/server';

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

const PROTECTED_PAGES = ['/dashboard', '/onboarding'];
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
    '/onboarding/:path*',
    '/api/onboarding/:path*',
    '/api/recalculate/:path*',
    '/api/swap-meal/:path*',
    '/api/chat/:path*',
    '/api/account/:path*',
    '/api/push/:path*',
  ],
};
