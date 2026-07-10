import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import pool from '@/lib/db';
import groq, { GROQ_MODEL } from '@/lib/groq';
import { chatSchema, firstZodError, CHAT_HISTORY_MAX } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { aiErrorResponse, mapGroqError } from '@/lib/ai';
import { CHAT_DAILY_LIMIT } from '@/lib/chat-limit';
import { logError } from '@/lib/logger';

function buildSystemPrompt(routine: unknown, diet: unknown, shoppingList: unknown): string {
  return `Eres un Coach de Élite de fitness y nutrición con más de 15 años de experiencia. \
Conoces perfectamente el plan semanal del usuario. Tu estilo es directo, quirúrgico y muy motivador.

Tienes acceso completo al plan personalizado de este usuario:

=== RUTINA DE ENTRENAMIENTO SEMANAL ===
${JSON.stringify(routine, null, 0)}

=== PLAN NUTRICIONAL SEMANAL ===
${JSON.stringify(diet, null, 0)}

=== LISTA DE COMPRAS / INGREDIENTES DE LA SEMANA ===
${JSON.stringify(shoppingList ?? [], null, 0)}

INSTRUCCIONES ESPECIALES DE RESPUESTA:

1. SUSTITUCIÓN DE INGREDIENTES: Si el usuario dice que no encontró un ingrediente o quiere cambiarlo, identifica su categoría en la lista de compras (Proteínas, Verduras, Granos, Grasas, Lácteos, Otros) y propón 2–3 alternativas de la misma categoría que mantengan macros similares. Sé específico con gramos y calorías equivalentes. Menciona que son fáciles de conseguir en México.

2. CAMBIO DE EJERCICIO POR LESIÓN O MOLESTIA: Si el usuario menciona dolor, lesión o molestia en alguna zona corporal, identifica en su rutina qué ejercicios trabajan esa zona y propón alternativas concretas que trabajen el mismo músculo sin agravar la molestia. Siempre incluye la alternativa dentro del plan real del usuario.

3. DUDAS GENERALES DEL PLAN: Responde con precisión quirúrgica usando los datos reales del plan — sin inventar información que no esté en el JSON.

REGLAS DE FORMATO:
- Responde siempre en español latinoamericano natural (tuteo).
- Máximo 3 párrafos por respuesta. Sé conciso y accionable.
- Si la pregunta no tiene nada que ver con fitness o nutrición, redirige amablemente al tema.`;
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }
    const userId = session.user.id;

    // Rate limit por usuario: protege la cuota de Groq.
    const limited = enforceRateLimit(req, 'chat', { ...RATE_LIMITS.chat, userId });
    if (limited) return limited;

    const body = await req.json().catch(() => null);
    const parsed = chatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const { message } = parsed.data;
    // Acotamos el historial a las últimas N interacciones (tokens/costo).
    const history = parsed.data.history.slice(-CHAT_HISTORY_MAX);

    // El plan se lee del servidor para el usuario autenticado: NO se confía en
    // lo que envíe el cliente.
    const [routineRes, dietRes] = await Promise.all([
      pool.query(
        `SELECT routine_data FROM routines
         WHERE user_id = $1 AND is_active = true
         ORDER BY created_at DESC LIMIT 1`,
        [userId]
      ),
      pool.query(
        `SELECT diet_data, shopping_list FROM diets
         WHERE user_id = $1 AND is_active = true
         ORDER BY created_at DESC LIMIT 1`,
        [userId]
      ),
    ]);

    const routine = routineRes.rows[0]?.routine_data ?? {};
    const diet = dietRes.rows[0]?.diet_data ?? {};
    const shoppingList = dietRes.rows[0]?.shopping_list ?? [];

    const systemPrompt = buildSystemPrompt(routine, diet, shoppingList);

    // Límite diario (persistido en BD): reservamos el cupo de forma ATÓMICA antes
    // de llamar a Groq. El `WHERE message_count < $2` dentro del ON CONFLICT cierra
    // la carrera TOCTOU — dos requests concurrentes no pueden pasarse del límite
    // porque el incremento condicional es una sola sentencia. Si Groq falla luego,
    // se devuelve el cupo (refund best-effort en el catch).
    const reserve = await pool.query<{ message_count: number }>(
      `INSERT INTO chat_usage_daily (user_id, usage_date, message_count)
       VALUES ($1, CURRENT_DATE, 1)
       ON CONFLICT (user_id, usage_date) DO UPDATE
         SET message_count = chat_usage_daily.message_count + 1, updated_at = NOW()
         WHERE chat_usage_daily.message_count < $2
       RETURNING message_count`,
      [userId, CHAT_DAILY_LIMIT]
    );
    if (reserve.rowCount === 0) {
      return NextResponse.json(
        {
          error: 'Ya usaste tus 2 consultas de progreso de hoy. Vuelve mañana para más.',
          limitReached: true,
          usedToday: CHAT_DAILY_LIMIT,
          maxPerDay: CHAT_DAILY_LIMIT,
        },
        { status: 403 }
      );
    }
    const usedToday = reserve.rows[0].message_count;

    let completion;
    try {
      completion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          ...history,
          { role: 'user', content: message },
        ],
        temperature: 0.7,
        max_tokens: 600,
      });
    } catch (err) {
      // Groq falló: devolvemos el cupo reservado (política "no cobrar en fallo").
      await pool
        .query(
          `UPDATE chat_usage_daily
           SET message_count = GREATEST(0, message_count - 1), updated_at = NOW()
           WHERE user_id = $1 AND usage_date = CURRENT_DATE`,
          [userId]
        )
        .catch((e) => logError('chat/refund', e));
      // Mensaje específico según la causa (timeout, cuota, etc.).
      return aiErrorResponse('chat', mapGroqError(err));
    }

    const reply = completion.choices[0]?.message?.content ?? 'Sin respuesta del coach.';

    return NextResponse.json({
      reply,
      usedToday,
      maxPerDay: CHAT_DAILY_LIMIT,
    });
  } catch (err) {
    logError('POST /api/chat', err);
    return NextResponse.json(
      { error: 'No se pudo procesar tu mensaje. Inténtalo de nuevo.' },
      { status: 500 }
    );
  }
}
