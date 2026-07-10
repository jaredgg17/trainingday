import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import pool from '@/lib/db';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { logError } from '@/lib/logger';

/** Exporta TODOS los datos del usuario autenticado como descarga JSON (GDPR). */
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }
    const userId = session.user.id;

    // La consulta abre 6 tablas con SELECT *; acota la repetición abusiva.
    const limited = enforceRateLimit(req, 'account-export', {
      ...RATE_LIMITS.accountExport,
      userId,
    });
    if (limited) return limited;

    const [user, profile, routines, diets, dailyLogs, weightLogs] = await Promise.all([
      // No se exporta password_hash.
      pool.query(
        'SELECT email, name, image, onboarding_completed, created_at FROM users WHERE id = $1',
        [userId]
      ),
      pool.query('SELECT * FROM user_profiles WHERE user_id = $1', [userId]),
      pool.query(
        `SELECT week_start_date, week_end_date, routine_data, justificacion_progreso, is_active, created_at
         FROM routines WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      ),
      pool.query(
        `SELECT week_start_date, week_end_date, diet_data, shopping_list, justificacion_progreso, is_active, created_at
         FROM diets WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      ),
      pool.query('SELECT * FROM daily_logs WHERE user_id = $1 ORDER BY log_date', [userId]),
      pool.query(
        'SELECT recorded_date, weight_kg, created_at FROM weight_logs WHERE user_id = $1 ORDER BY recorded_date',
        [userId]
      ),
    ]);

    const data = {
      exported_at: new Date().toISOString(),
      account: user.rows[0] ?? null,
      profile: profile.rows[0] ?? null,
      routines: routines.rows,
      diets: diets.rows,
      daily_logs: dailyLogs.rows,
      weight_logs: weightLogs.rows,
    };

    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="training-day-mis-datos.json"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    logError('GET /api/account/export', err);
    return NextResponse.json({ error: 'No se pudieron exportar tus datos.' }, { status: 500 });
  }
}
