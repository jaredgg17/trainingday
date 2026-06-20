import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import groq, { GROQ_MODEL } from '@/lib/groq';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatBody {
  message: string;
  history: ChatMessage[];
  context: {
    routine: unknown;
    diet: unknown;
    shoppingList?: unknown;
  };
}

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

    const body = (await req.json()) as ChatBody;
    const { message, history, context } = body;

    if (!message?.trim()) {
      return NextResponse.json({ error: 'El mensaje no puede estar vacío.' }, { status: 400 });
    }

    const systemPrompt = buildSystemPrompt(
      context?.routine ?? {},
      context?.diet ?? {},
      context?.shoppingList ?? []
    );

    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        ...(Array.isArray(history) ? history : []),
        { role: 'user', content: message.trim() },
      ],
      temperature: 0.7,
      max_tokens: 600,
    });

    const reply = completion.choices[0]?.message?.content ?? 'Sin respuesta del coach.';

    return NextResponse.json({ reply });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error desconocido';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
