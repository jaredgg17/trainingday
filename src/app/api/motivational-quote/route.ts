import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import groq, { GROQ_MODEL } from '@/lib/groq';
import { motivationalQuoteSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { logError } from '@/lib/logger';

type AchievementType = 'day_complete' | 'pr_broken';

// Fallbacks si Groq falla: la UI SIEMPRE recibe una frase usable.
const FALLBACK: Record<AchievementType, string> = {
  day_complete: 'HOY GANASTE EL DÍA',
  pr_broken: 'NUEVO LÍMITE ESTABLECIDO',
};

function buildPrompt(
  achievementType: AchievementType,
  streakDays: number,
  workoutFocus: string,
  prExercise?: string
): string {
  if (achievementType === 'pr_broken') {
    return `Genera una frase motivacional en español. Máximo 6 palabras. Solo mayúsculas. Sin signos de exclamación. Estilo agresivo y directo. Contexto: nuevo récord personal en ${prExercise ?? 'tu ejercicio'}.`;
  }
  return `Genera una frase motivacional en español. Máximo 6 palabras. Solo mayúsculas. Sin signos de exclamación. Estilo agresivo y directo. Contexto: entrenamiento de ${workoutFocus}, racha de ${streakDays} días.`;
}

/** Normaliza la salida del modelo: sin comillas, sin puntuación de borde, sin
 *  exclamaciones, en MAYÚSCULAS. Devuelve '' si no queda nada utilizable. */
function cleanQuote(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim();
  s = s.replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, '').trim();   // comillas envolventes
  s = s.replace(/[!¡]/g, '').trim();                          // sin exclamaciones
  s = s.replace(/^[\s.,;:¿?-]+|[\s.,;:¿?-]+$/g, '').trim();   // puntuación de borde
  return s ? s.toLocaleUpperCase('es') : '';
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }
    const userId = session.user.id;

    // Rate limit por usuario: protege la cuota de Groq.
    const limited = enforceRateLimit(req, 'motivationalQuote', {
      ...RATE_LIMITS.motivationalQuote,
      userId,
    });
    if (limited) return limited;

    const body = await req.json().catch(() => null);
    const parsed = motivationalQuoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const { achievementType, streakDays, workoutFocus, prExercise } = parsed.data;

    try {
      const completion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [
          { role: 'user', content: buildPrompt(achievementType, streakDays, workoutFocus, prExercise) },
        ],
        // max_tokens bajo + temperatura alta: frase corta y variada, mínimo costo.
        temperature: 0.8,
        max_tokens: 20,
      });
      const quote = cleanQuote(completion.choices[0]?.message?.content ?? '');
      return NextResponse.json({ quote: quote || FALLBACK[achievementType] });
    } catch (err) {
      // Groq caído/saturado: no es fatal, devolvemos el fallback hardcodeado.
      logError('motivational-quote/groq', err);
      return NextResponse.json({ quote: FALLBACK[achievementType] });
    }
  } catch (err) {
    logError('POST /api/motivational-quote', err);
    return NextResponse.json(
      { error: 'No se pudo generar la frase. Inténtalo de nuevo.' },
      { status: 500 }
    );
  }
}
