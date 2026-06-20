import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { forgotPasswordSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { generateToken, expiryFromNow, RESET_TOKEN_TTL_MS } from '@/lib/tokens';
import { sendPasswordResetEmail } from '@/lib/email';
import { logError } from '@/lib/logger';

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, 'forgot-password', RATE_LIMITS.forgotPassword);
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => null);
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const { email } = parsed.data;

    const result = await pool.query<{ id: string; password_hash: string | null }>(
      'SELECT id, password_hash FROM users WHERE email = $1',
      [email]
    );
    const user = result.rows[0];

    // Solo enviamos si la cuenta existe y tiene contraseña (no es solo Google).
    if (user && user.password_hash) {
      const token = generateToken();
      await pool.query(
        'INSERT INTO password_reset_tokens (token, user_id, expires_at) VALUES ($1, $2, $3)',
        [token, user.id, expiryFromNow(RESET_TOKEN_TTL_MS)]
      );
      await sendPasswordResetEmail(email, token);
    }

    // Respuesta genérica idéntica exista o no el correo (anti-enumeración).
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    logError('POST /api/auth/forgot-password', err);
    return NextResponse.json({ error: 'Error interno del servidor.' }, { status: 500 });
  }
}
