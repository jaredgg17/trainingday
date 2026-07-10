import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import pool from '@/lib/db';
import { registerSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { generateToken, expiryFromNow, VERIFY_TOKEN_TTL_MS } from '@/lib/tokens';
import { sendVerificationEmail } from '@/lib/email';
import { generateDisplayId, isDisplayIdCollision } from '@/lib/display-id';
import { logError } from '@/lib/logger';

export async function POST(req: NextRequest) {
  // Rate limit por IP: frena spam de registro y fuerza bruta.
  const limited = enforceRateLimit(req, 'register', RATE_LIMITS.register);
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const { email, password } = parsed.data;

    const passwordHash = await bcrypt.hash(password, 12);

    // ON CONFLICT DO NOTHING: si el email ya existe no se inserta nada.
    // display_id es UNIQUE → si el aleatorio colisiona, reintentamos una vez.
    let inserted: { rows: { id: string }[] };
    for (let attempt = 0; ; attempt++) {
      try {
        inserted = await pool.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, display_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (email) DO NOTHING
           RETURNING id`,
          [email, passwordHash, generateDisplayId()]
        );
        break;
      } catch (err) {
        if (isDisplayIdCollision(err) && attempt < 1) continue;
        throw err;
      }
    }

    // Solo para cuentas NUEVAS: envía el correo de verificación (suave).
    const newUserId = inserted.rows[0]?.id;
    if (newUserId) {
      const token = generateToken();
      await pool.query(
        'INSERT INTO email_verification_tokens (token, user_id, expires_at) VALUES ($1, $2, $3)',
        [token, newUserId, expiryFromNow(VERIFY_TOKEN_TTL_MS)]
      );
      await sendVerificationEmail(email, token);
    }

    // Respuesta genérica e idéntica exista o no el correo: cierra la
    // enumeración de cuentas. El cliente intenta iniciar sesión a continuación;
    // si las credenciales no coinciden, el error proviene del flujo de login.
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    logError('POST /api/auth/register', err);
    return NextResponse.json({ error: 'Error interno del servidor.' }, { status: 500 });
  }
}
