import { NextRequest, NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { DISPLAY_ID_RE, INVITE_COOKIE } from '@/lib/league';

/**
 * Guarda el código de invitación en una cookie httpOnly antes de mandar al
 * visitante al onboarding. Al completar el onboarding, /api/onboarding resuelve
 * la cookie y conecta la amistad en la misma transacción.
 *
 * Ruta pública a propósito (el visitante aún no tiene cuenta).
 */
export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, 'invite-cookie', { limit: 20, windowMs: 60_000 });
  if (limited) return limited;

  const body = await req.json().catch(() => null);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!DISPLAY_ID_RE.test(code)) {
    return NextResponse.json({ error: 'Código de invitación inválido.' }, { status: 400 });
  }

  const res = NextResponse.json({ success: true });
  res.cookies.set(INVITE_COOKIE, code, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 días
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}
