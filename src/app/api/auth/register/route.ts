import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import pool from '@/lib/db';
import { registerSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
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
    await pool.query(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING`,
      [email, passwordHash]
    );

    // Respuesta genérica e idéntica exista o no el correo: cierra la
    // enumeración de cuentas. El cliente intenta iniciar sesión a continuación;
    // si las credenciales no coinciden, el error proviene del flujo de login.
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    logError('POST /api/auth/register', err);
    return NextResponse.json({ error: 'Error interno del servidor.' }, { status: 500 });
  }
}
