import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/auth';
import pool from '@/lib/db';
import { firstZodError } from '@/lib/validation';
import { enforceRateLimit } from '@/lib/rate-limit';
import { logError } from '@/lib/logger';

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(1).max(500),
    auth: z.string().min(1).max(500),
  }),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }
  const userId = session.user.id;

  const limited = enforceRateLimit(req, 'push-subscribe', { limit: 10, windowMs: 60_000, userId });
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => null);
    const parsed = subscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const { endpoint, keys } = parsed.data;

    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id`,
      [userId, endpoint, keys.p256dh, keys.auth]
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    logError('POST /api/push/subscribe', err);
    return NextResponse.json({ error: 'No se pudo registrar la suscripción.' }, { status: 500 });
  }
}
