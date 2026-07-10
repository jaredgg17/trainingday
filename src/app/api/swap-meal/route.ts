import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import pool from '@/lib/db';
import type { MealItem } from '@/types/dashboard';
import { swapMealSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { generateValidatedPlan, aiErrorResponse } from '@/lib/ai';
import { validateMealAlternatives, type Meal } from '@/lib/plan-validation';
import { logError } from '@/lib/logger';

interface SwapMealBody {
  mealType: string; // ej. "Desayuno"
  currentName: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

function buildSystemPrompt(): string {
  return `IDIOMA OBLIGATORIO: Toda tu respuesta — nombres de platillos, ingredientes y cualquier texto — DEBE estar en español nativo latinoamericano. PROHIBIDO escribir cualquier palabra en inglés, sin excepciones.

Eres un chef nutricional experto en sustitución isocalórica de comidas. Tu especialidad es crear platillos alternativos que igualan con precisión matemática las calorías y macronutrientes de un platillo original.

Responde ÚNICAMENTE con un objeto JSON válido. Sin bloques markdown, sin explicaciones, sin texto introductorio ni posterior al JSON. Tu respuesta completa debe ser parseable por JSON.parse() sin ningún preprocesamiento.

REGLA DE ORO — INQUEBRANTABLE:
Los 3 platillos nuevos DEBEN igualar matemáticamente las mismas calorías y macros del platillo original (con un margen de error máximo de +/- 5g en proteínas, carbohidratos y grasas, y +/- 25 kcal en calorías). Usa gramajes exactos y devuelve todo en español nativo.

REGLA DE GRAMAJES EXACTOS (CERO AMBIGÜEDAD):
Está PROHIBIDO usar medidas ambiguas como "una porción", "un plato", "una taza" o "al gusto".
SIEMPRE especifica cantidades exactas en el nombre del platillo:
  - Gramos: "200g de pechuga de pollo a la plancha"
  - Mililitros: "250ml de leche descremada"
  - Piezas exactas con peso: "3 huevos enteros (aprox. 165g)"
Los gramajes descritos en el campo "name" deben ser coherentes con las calorías y macros declarados.

REGLA DE INGREDIENTES ESTRUCTURADOS:
Además del campo "name" legible, cada platillo DEBE incluir el campo "ingredients": un arreglo con CADA ingrediente del platillo como objeto { "name": "...", "quantity": "..." } (cantidad exacta en gramos, mililitros o piezas con peso). Esta lista alimenta la lista de súper, así que debe incluir absolutamente todo lo que lleva el platillo, sin omitir condimentos ni acompañamientos.

REGLA DE VARIEDAD:
Los 3 platillos deben ser claramente DIFERENTES entre sí y DIFERENTES del platillo original. Nada de variaciones triviales del mismo plato.

Devuelve ÚNICAMENTE esta estructura JSON exacta:
{
  "alternatives": [
    { "name": "200g de tilapia al horno + 150g de arroz integral cocido + 100g de ejotes al vapor", "calories": 600, "protein_g": 40, "carbs_g": 70, "fat_g": 15, "ingredients": [ { "name": "Tilapia", "quantity": "200g" }, { "name": "Arroz integral", "quantity": "150g" }, { "name": "Ejotes", "quantity": "100g" } ] },
    { "name": "...", "calories": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0, "ingredients": [ { "name": "...", "quantity": "..." } ] },
    { "name": "...", "calories": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0, "ingredients": [ { "name": "...", "quantity": "..." } ] }
  ]
}
El arreglo "alternatives" debe contener EXACTAMENTE 3 platillos, cada uno con su arreglo "ingredients".`;
}

function buildUserPrompt(body: SwapMealBody, dietPrefs: string): string {
  return `Necesito 3 alternativas para reemplazar este platillo de mi plan:

- Tiempo de comida: ${body.mealType}
- Platillo original: "${body.currentName}"
- Calorías: ${body.calories} kcal
- Proteínas: ${body.protein_g}g
- Carbohidratos: ${body.carbs_g}g
- Grasas: ${body.fat_g}g
- Preferencias alimentarias del usuario: ${dietPrefs}

Genera 3 platillos diferentes apropiados para ${body.mealType.toLowerCase()}, respetando las preferencias alimentarias, que igualen estas calorías y macros (margen máximo +/- 5g por macro). Devuelve únicamente el JSON.`;
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }
    const userId = session.user.id;

    // Rate limit por usuario (protege la cuota de Groq).
    const limited = enforceRateLimit(req, 'swapMeal', { ...RATE_LIMITS.swapMeal, userId });
    if (limited) return limited;

    const rawBody = await req.json().catch(() => null);
    const parsedBody = swapMealSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json({ error: firstZodError(parsedBody.error) }, { status: 400 });
    }
    const body: SwapMealBody = parsedBody.data;

    const profileResult = await pool.query(
      `SELECT dietary_preferences FROM user_profiles WHERE user_id = $1`,
      [userId]
    );
    const rawPrefs = profileResult.rows[0]?.dietary_preferences;
    const dietPrefs =
      Array.isArray(rawPrefs) && rawPrefs.length > 0
        ? (rawPrefs as string[]).join(', ')
        : 'sin restricciones alimentarias';

    // Genera 3 alternativas y valida que igualen macros/calorías del original
    // (±25 kcal, ±5 g). Reintenta el prompt una vez si no cumplen.
    let alternatives: Meal[];
    try {
      alternatives = await generateValidatedPlan<Meal[]>({
        context: 'swap-meal',
        system: buildSystemPrompt(),
        user: buildUserPrompt(body, dietPrefs),
        temperature: 0.8,
        maxTokens: 1024,
        validate: (raw) => {
          const obj = (raw ?? {}) as Record<string, unknown>;
          return validateMealAlternatives(obj.alternatives, {
            calories: body.calories,
            protein_g: body.protein_g,
            carbs_g: body.carbs_g,
            fat_g: body.fat_g,
          });
        },
      });
    } catch (err) {
      return aiErrorResponse('swap-meal', err);
    }

    // Round macros so the UI shows clean integers like the rest of the plan.
    // Conservamos `ingredients` (fuente de verdad para la lista de súper cuando
    // el usuario aplica el swap).
    const cleaned: MealItem[] = alternatives.map((m) => ({
      name: m.name.trim(),
      calories: Math.round(m.calories),
      protein_g: Math.round(m.protein_g),
      carbs_g: Math.round(m.carbs_g),
      fat_g: Math.round(m.fat_g),
      ingredients: m.ingredients.map((ing) => ({
        name: ing.name.trim(),
        quantity: ing.quantity.trim(),
      })),
    }));

    return NextResponse.json({ alternatives: cleaned });
  } catch (err) {
    logError('POST /api/swap-meal', err);
    return NextResponse.json(
      { error: 'No se pudieron generar alternativas. Inténtalo de nuevo.' },
      { status: 500 }
    );
  }
}
