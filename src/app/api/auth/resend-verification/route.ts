import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import pool from '@/lib/db';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { generateToken, expiryFromNow, VERIFY_TOKEN_TTL_MS } from '@/lib/tokens';
import { sendVerificationEmail } from '@/lib/email';
import { logError } from '@/lib/logger';

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }
  const userId = session.user.id;

  const limited = enforceRateLimit(req, 'resend-verification', {
    ...RATE_LIMITS.resendVerification,
    userId,
  });
  if (limited) return limited;

  try {
    const result = await pool.query<{ email: string; email_verified: boolean }>(
      'SELECT email, email_verified FROM users WHERE id = $1',
      [userId]
    );
    const user = result.rows[0];
    if (!user) {
      return NextResponse.json({ error: 'Usuario no encontrado.' }, { status: 404 });
    }
    if (user.email_verified) {
      return NextResponse.json({ success: true, alreadyVerified: true });
    }

    const token = generateToken();
    await pool.query(
      'INSERT INTO email_verification_tokens (token, user_id, expires_at) VALUES ($1, $2, $3)',
      [token, userId, expiryFromNow(VERIFY_TOKEN_TTL_MS)]
    );
    await sendVerificationEmail(user.email, token);

    return NextResponse.json({ success: true });
  } catch (err) {
    logError('POST /api/auth/resend-verification', err);
    return NextResponse.json({ error: 'No se pudo reenviar el correo.' }, { status: 500 });
  }
}
