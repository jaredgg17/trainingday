import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import pool, { withTransaction } from '@/lib/db';
import { resetPasswordSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { logError } from '@/lib/logger';

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, 'reset-password', RATE_LIMITS.resetPassword);
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => null);
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const { token, password } = parsed.data;

    const tokenRes = await pool.query<{ user_id: string; expires_at: string; used: boolean }>(
      'SELECT user_id, expires_at, used FROM password_reset_tokens WHERE token = $1',
      [token]
    );
    const row = tokenRes.rows[0];
    if (!row || row.used || new Date(row.expires_at) <= new Date()) {
      return NextResponse.json(
        { error: 'El enlace es inválido o expiró. Solicita uno nuevo.' },
        { status: 400 }
      );
    }

    const hash = await bcrypt.hash(password, 12);
    await withTransaction(async (client) => {
      await client.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [
        row.user_id,
        hash,
      ]);
      // Invalida este y cualquier otro token de reset pendiente del usuario.
      await client.query(
        'UPDATE password_reset_tokens SET used = true WHERE user_id = $1 AND used = false',
        [row.user_id]
      );
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    logError('POST /api/auth/reset-password', err);
    return NextResponse.json({ error: 'No se pudo restablecer la contraseña.' }, { status: 500 });
  }
}
