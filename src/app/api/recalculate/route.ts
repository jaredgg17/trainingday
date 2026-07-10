import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import pool, { withTransaction } from '@/lib/db';
import { recalculateSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { generateValidatedPlan, aiErrorResponse } from '@/lib/ai';
import {
  validateRoutine,
  validateDiet,
  validateShoppingList,
  completeShoppingList,
  type Routine,
  type Diet,
  type ShoppingItem,
} from '@/lib/plan-validation';
import { getWeekStartDate } from '@/lib/dates';
import { logError } from '@/lib/logger';

type RecalculateTarget = 'routine' | 'diet' | 'both';

interface RecalcPlan {
  routine?: Routine;
  diet?: Diet;
  shoppingList?: ShoppingItem[];
  justificacion: string | null;
}

interface ComplianceLog {
  workout_completed: boolean;
  meals_completed: number;
  missing_exercises_reason: string | null;
  completed_exercises: boolean[] | null;
}

async function fetchWeeklyCompliance(userId: string): Promise<string> {
  const result = await pool.query<ComplianceLog>(
    `SELECT workout_completed, meals_completed, missing_exercises_reason, completed_exercises
     FROM daily_logs
     WHERE user_id = $1 AND log_date >= CURRENT_DATE - INTERVAL '7 days'
     ORDER BY log_date ASC`,
    [userId]
  );

  const logs = result.rows;
  if (logs.length === 0) return '';

  const totalDays = logs.length;
  const workoutsCompleted = logs.filter((l) => l.workout_completed).length;
  const avgMeals = (
    logs.reduce((sum, l) => sum + (l.meals_completed ?? 0), 0) / totalDays
  ).toFixed(1);

  const reasons = logs
    .filter((l) => l.missing_exercises_reason)
    .map((l) => `"${l.missing_exercises_reason}"`)
    .join('\n  • ');

  const partialDays = logs.filter((l) => {
    if (!Array.isArray(l.completed_exercises) || l.completed_exercises.length === 0) return false;
    return l.completed_exercises.some((v) => !v);
  });
  const partialSummary =
    partialDays.length > 0
      ? `\n- Días con rutina incompleta: ${partialDays
          .map((l) => {
            const arr = l.completed_exercises as boolean[];
            const done = arr.filter(Boolean).length;
            return `${done}/${arr.length} ejercicios`;
          })
          .join(', ')}`
      : '';

  let ctx = `
HISTORIAL DE CUMPLIMIENTO DE LA SEMANA ANTERIOR — LEE ESTO ANTES DE GENERAR EL NUEVO PLAN:
- Días registrados: ${totalDays} de 7
- Entrenamientos completados: ${workoutsCompleted} de ${totalDays}
- Promedio de comidas completadas al día: ${avgMeals} de 4${partialSummary}`;

  if (reasons) {
    ctx += `\n- Motivos registrados de ejercicios incompletos (ADAPTA EL PLAN EN BASE A ESTOS):\n  • ${reasons}`;
  }

  return ctx;
}

function buildSystemPrompt(): string {
  return `IDIOMA OBLIGATORIO: Toda tu respuesta — platillos, ejercicios, ingredientes, notas y cualquier texto — DEBE estar en español nativo latinoamericano. PROHIBIDO escribir cualquier palabra en inglés, sin excepciones.

Eres un entrenador de élite y nutricionista experto con profundo conocimiento en fisiología del ejercicio y nutrición deportiva.
Responde ÚNICAMENTE con un objeto JSON válido. Sin bloques markdown, sin explicaciones, sin texto introductorio ni posterior al JSON. Tu respuesta completa debe ser parseable por JSON.parse() sin ningún preprocesamiento.

REGLAS MATEMÁTICAS INQUEBRANTABLES — DEBES CUMPLIRLAS SIN EXCEPCIÓN:

REGLA 1 — GRAMAJES EXACTOS (CERO AMBIGÜEDAD):
Está PROHIBIDO usar medidas ambiguas como "una porción", "un plato", "una taza", "al gusto" o cualquier medida imprecisa.
SIEMPRE especifica cantidades exactas en el nombre del platillo:
  - Gramos: "200g de pechuga de pollo cruda a la plancha"
  - Mililitros: "250ml de leche descremada"
  - Piezas exactas con peso: "3 huevos enteros (aprox. 165g)"
Los gramajes de los ingredientes descritos en el campo "name" deben ser coherentes con las calorías declaradas en ese platillo.

REGLA 2 — TDEE Y OBJETIVO CALÓRICO:
Antes de generar el plan, calcula internamente el TDEE usando la Fórmula de Mifflin-St Jeor:
  - Hombres: (10 × peso_kg) + (6.25 × altura_cm) − (5 × edad) + 5
  - Mujeres: (10 × peso_kg) + (6.25 × altura_cm) − (5 × edad) − 161
  Multiplica por el factor de actividad: sedentario=1.2, ligero=1.375, moderado=1.55, activo=1.725, muy_activo=1.9
Aplica el ajuste según la meta:
  - "perder grasa": aplica un déficit del 15–20% del TDEE (o mayor si el objetivo son más de 10 kg)
  - "ganar músculo" con nivel activo o muy_activo: superávit del 10–15% (resultado mínimo: 2800 kcal)
  - "mantener": igual al TDEE calculado
  - "resistencia": igual al TDEE o +5% según intensidad
El resultado de este cálculo DEBE ser el valor de "daily_calories" en el JSON.

REGLA 3 — CONSISTENCIA MATEMÁTICA DE CALORÍAS:
Para CADA uno de los 7 días la siguiente ecuación debe cumplirse de forma exacta:
  breakfast.calories + lunch.calories + dinner.calories + snack.calories = daily_calories
Los macros globales deben ser coherentes: (protein_g × 4) + (carbs_g × 4) + (fat_g × 9) ≈ daily_calories (tolerancia máxima ±3%).
OBLIGATORIO: Los 7 días (lunes, martes, miercoles, jueves, viernes, sabado, domingo) DEBEN estar completamente desarrollados, cada uno con sus 4 comidas reales (breakfast, lunch, dinner, snack) con name, calories y macros. Está TERMINANTEMENTE PROHIBIDO dejar días vacíos, objetos {} o placeholders. Repite el nivel de detalle del primer día en TODOS los días, incluidos sábado y domingo.

REGLA 4 — VOLUMEN DE ENTRENAMIENTO DINÁMICO:
Lee el nivel de actividad del usuario y aplica estrictamente:
  - "sedentario" o "ligeramente activo" → rutinas de ADAPTACIÓN con 3–4 ejercicios por día de entrenamiento.
  - "moderado", "activo" o "muy activo" → MÍNIMO 5–6 ejercicios por día de entrenamiento, incluyendo ejercicios compuestos pesados (sentadilla, peso muerto, press de banca, remo con barra, etc.) y ejercicios de aislamiento.
Los días de descanso DEBEN tener exercises: [] y duration_minutes: 0.

REGLA 5 — JUSTIFICACIÓN DE PROGRESO (OBLIGATORIA):
Incluye SIEMPRE el campo "justificacion_progreso" en el JSON raíz. Este campo debe contener entre 3 y 5 párrafos en español nativo latinoamericano, amigables y motivadores, que expliquen:
  1. Por qué las calorías y la rutina están diseñadas de esa forma específica para este usuario (cálculo TDEE, meta, nivel de actividad).
  2. Si el usuario es "sedentario" o "ligeramente activo", O si su meta es "ganar músculo" y aún está iniciando: explica con detalle la progresión ADAPTATIVA — por qué el cuerpo necesita semanas de adaptación antes de alcanzar el volumen y las calorías máximas teóricas. Menciona los riesgos reales de avanzar demasiado rápido: problemas gastrointestinales por volumen de comida excesivo, fatiga muscular aguda, riesgo de lesiones por carga prematura, y posible impacto metabólico negativo.
  3. Qué esperar en las primeras 2–4 semanas (adaptación, posible DOMS, ajuste del apetito) y cómo progresará el plan con el tiempo.
El texto debe ser cálido, motivador y usar lenguaje cercano (tuteo latinoamericano). NO uses tecnicismos en exceso.

REGLA 6 — ADAPTACIÓN EMPÁTICA AL HISTORIAL DE CUMPLIMIENTO:
Si en el prompt del usuario aparece la sección "HISTORIAL DE CUMPLIMIENTO DE LA SEMANA ANTERIOR", léela ANTES de diseñar el plan y aplica estas adaptaciones:
  - Menciones de "falta de tiempo", "tiempo", "ocupado" → Reduce la duración de las sesiones a 30–45 min y prioriza ejercicios compuestos de alta eficiencia. Elimina ejercicios de aislamiento secundarios.
  - Menciones de "lesión", "dolor", "lastimé", "me duele" → Elimina o reemplaza ejercicios que involucren esa zona corporal. Describe qué modificaste.
  - Menciones de "fatiga", "cansancio", "agotamiento" → Reduce el volumen total (1–2 series menos por ejercicio o un día de entrenamiento menos). Añade un día de descanso activo extra.
  - Promedio de comidas < 3.0 → Simplifica el plan nutricional con comidas de menos ingredientes y preparación más rápida (máx. 3 ingredientes por platillo).
  - Cumplimiento alto de entrenamientos (≥ 5/7) y comidas (≥ 3.5/4) → Progresa levemente el volumen o las cargas. Menciona el avance con orgullo.
En el campo "justificacion_progreso", MENCIONA EXPLÍCITAMENTE Y DE FORMA CÁLIDA que leíste su historial de la semana anterior y cómo adaptaste el plan en consecuencia. Usa frases como "Noté que...", "Vi que tuviste problemas con...", "Como registraste...".`;
}

function buildRoutineSchema(): string {
  return `{
  "justificacion_progreso": "Tu plan está diseñado específicamente para... [3-5 párrafos explicando la progresión adaptativa]",
  "routine": {
    "lunes": { "name": "Día de Pecho y Tríceps", "focus": "Pecho, Tríceps", "duration_minutes": 55, "exercises": [{ "name": "Press de banca con barra", "sets": 4, "reps": "8-10", "rest_seconds": 90, "notes": "Mantén los omóplatos retraídos y la espalda apoyada" }] },
    "martes": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "miercoles": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "jueves": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "viernes": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "sabado": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "domingo": { "name": "Descanso activo", "focus": "Descanso", "duration_minutes": 0, "exercises": [] }
  }
}`;
}

function buildDietSchema(): string {
  return `{
  "justificacion_progreso": "Tu plan está diseñado específicamente para... [3-5 párrafos explicando la progresión adaptativa]",
  "diet": {
    "daily_calories": 2000,
    "macros": { "protein_g": 150, "carbs_g": 200, "fat_g": 65 },
    "days": {
      "lunes": {
        "breakfast": { "name": "200g avena cocida + 2 huevos enteros (110g) + 250ml leche descremada", "calories": 450, "protein_g": 30, "carbs_g": 50, "fat_g": 12, "ingredients": [ { "name": "Avena tradicional", "quantity": "200g" }, { "name": "Huevo entero", "quantity": "2 piezas (110g)" }, { "name": "Leche descremada", "quantity": "250ml" } ] },
        "lunch": { "name": "180g pechuga de pollo a la plancha + 150g arroz blanco cocido + 200g brócoli al vapor", "calories": 600, "protein_g": 40, "carbs_g": 70, "fat_g": 15, "ingredients": [ { "name": "Pechuga de pollo", "quantity": "180g" }, { "name": "Arroz blanco", "quantity": "150g" }, { "name": "Brócoli", "quantity": "200g" } ] },
        "dinner": { "name": "150g salmón al horno + 200g camote cocido + 100g espinacas salteadas con 10ml aceite de oliva", "calories": 550, "protein_g": 38, "carbs_g": 55, "fat_g": 14, "ingredients": [ { "name": "Salmón", "quantity": "150g" }, { "name": "Camote", "quantity": "200g" }, { "name": "Espinacas", "quantity": "100g" }, { "name": "Aceite de oliva", "quantity": "10ml" } ] },
        "snack": { "name": "200g yogur griego natural + 30g nueces + 1 manzana mediana (150g)", "calories": 200, "protein_g": 12, "carbs_g": 25, "fat_g": 5, "ingredients": [ { "name": "Yogur griego natural", "quantity": "200g" }, { "name": "Nueces", "quantity": "30g" }, { "name": "Manzana", "quantity": "1 pieza (150g)" } ] }
      },
      "martes": {}, "miercoles": {}, "jueves": {}, "viernes": {}, "sabado": {}, "domingo": {}
    }
  },
  "shopping_list": [
    { "ingredient": "Pechuga de pollo", "quantity": "1.2kg", "category": "Proteínas", "checked": false },
    { "ingredient": "Avena tradicional", "quantity": "800g", "category": "Granos", "checked": false }
  ]
}
Las categorías del shopping_list deben ser exactamente una de: Proteínas, Verduras, Frutas, Granos, Lácteos, Grasas, Otros.`;
}

function buildUserPrompt(
  profile: Record<string, unknown>,
  reason: string,
  target: RecalculateTarget,
  complianceContext: string
): string {
  const goalLabels: Record<string, string> = {
    lose_weight: 'perder grasa (déficit calórico)',
    gain_muscle: 'ganar músculo (superávit calórico, entrenamiento de fuerza)',
    maintain: 'mantener peso y construir hábitos saludables',
    endurance: 'mejorar resistencia cardiovascular y rendimiento atlético',
  };

  const activityLabels: Record<string, string> = {
    sedentary: 'sedentario (trabajo de escritorio, poco movimiento)',
    light: 'ligeramente activo (1-2 días de ejercicio por semana)',
    moderate: 'moderadamente activo (3-4 días de ejercicio por semana)',
    active: 'activo (5-6 días de ejercicio por semana)',
    very_active: 'muy activo (entrenamiento intenso diario)',
  };

  const dietPrefs =
    Array.isArray(profile.dietary_preferences) && profile.dietary_preferences.length > 0
      ? (profile.dietary_preferences as string[]).join(', ')
      : 'sin restricciones alimentarias';

  const whatToGenerate =
    target === 'routine'
      ? 'una NUEVA rutina de entrenamiento de 7 días'
      : target === 'diet'
      ? 'un NUEVO plan de nutrición de 7 días y lista de compras'
      : 'un NUEVO plan completo de entrenamiento y nutrición de 7 días';

  const schemaToReturn =
    target === 'routine'
      ? buildRoutineSchema()
      : target === 'diet'
      ? buildDietSchema()
      : `{${buildRoutineSchema().slice(1, -1)},${buildDietSchema().slice(1, -1)}}`;

  const weightLossContext =
    profile.main_goal === 'lose_weight' && profile.target_weight_loss
      ? `\n- Objetivo de pérdida de peso: ${profile.target_weight_loss} kg`
      : '';

  const isHighActivity = ['moderate', 'active', 'very_active'].includes(
    profile.activity_level as string
  );
  const exerciseVolumeNote = isHighActivity
    ? 'OBLIGATORIO: mínimo 5–6 ejercicios por día de entrenamiento (compuestos + aislamiento).'
    : 'Genera rutinas de adaptación con 3–4 ejercicios por día de entrenamiento.';

  return `Regenera ${whatToGenerate} para este usuario.

MOTIVO DEL RECALCULO: "${reason}"
Adapta el plan específicamente para abordar este motivo.

Perfil del usuario:
- Edad: ${profile.age} años
- Género: ${profile.gender}
- Estatura: ${profile.height_cm} cm
- Peso: ${profile.weight_kg} kg
- Nivel de actividad: ${activityLabels[profile.activity_level as string] ?? profile.activity_level}
- Lugar de entrenamiento: ${profile.training_location === 'gym' ? 'gimnasio (máquinas y pesas libres)' : 'casa (sin equipo o con mancuernas básicas)'}
- Tiempo disponible por semana: ${profile.weekly_time_hours} horas
- Meta principal: ${goalLabels[profile.main_goal as string] ?? profile.main_goal}${weightLossContext}
- Preferencias alimentarias: ${dietPrefs}
- Restricciones médicas: ${profile.medical_restrictions || 'ninguna'}

INSTRUCCIONES DE CÁLCULO OBLIGATORIAS:
1. Calcula el TDEE con Mifflin-St Jeor usando los datos anteriores, luego aplica el ajuste de meta para obtener daily_calories.
2. Reparte daily_calories entre los 4 tiempos de comida de cada día: breakfast + lunch + dinner + snack = daily_calories exactamente.
3. En el campo "name" de cada comida, describe el platillo de forma legible con gramajes exactos (gramos, mililitros o piezas con peso). Además, en el nuevo campo "ingredients", desglosa CADA ingrediente de esa comida como un objeto { "name": "...", "quantity": "..." } — esta lista es la que se usa para construir la lista de súper, así que debe incluir absolutamente todo lo que lleva el platillo, sin omitir condimentos ni acompañamientos.
4. Rutina: ${exerciseVolumeNote}
${complianceContext}

Devuelve ÚNICAMENTE esta estructura JSON exacta:

${schemaToReturn}`;
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }
    const userId = session.user.id;

    // Rate limit por usuario (protege la cuota de Groq).
    const limited = enforceRateLimit(req, 'recalculate', { ...RATE_LIMITS.recalculate, userId });
    if (limited) return limited;

    const rawBody = await req.json().catch(() => null);
    const parsed = recalculateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const { reason, target } = parsed.data;

    // Fetch user profile and previous week compliance in parallel
    const [profileResult, complianceContext] = await Promise.all([
      pool.query(
        `SELECT age, gender, height_cm, weight_kg, activity_level, training_location,
                weekly_time_hours, main_goal, dietary_preferences, medical_restrictions,
                target_weight_loss
         FROM user_profiles WHERE user_id = $1`,
        [userId]
      ),
      fetchWeeklyCompliance(userId),
    ]);

    if (profileResult.rows.length === 0) {
      return NextResponse.json(
        { error: 'Perfil no encontrado. Completa el onboarding.' },
        { status: 404 }
      );
    }

    const profile = profileResult.rows[0] as Record<string, unknown>;

    // Genera el plan y valida su matemática (reintenta el prompt una vez).
    let plan: RecalcPlan;
    try {
      plan = await generateValidatedPlan<RecalcPlan>({
        context: 'recalculate',
        system: buildSystemPrompt(),
        user: buildUserPrompt(profile, reason, target, complianceContext),
        // 8192 = máximo de salida del modelo (valores mayores -> Groq 400).
        maxTokens: 8192,
        validate: (raw) => {
          const obj = (raw ?? {}) as Record<string, unknown>;
          const justificacion =
            typeof obj.justificacion_progreso === 'string' ? obj.justificacion_progreso.trim() : null;
          const data: RecalcPlan = { justificacion };

          if (target === 'routine' || target === 'both') {
            const routine = validateRoutine(obj.routine);
            if (!routine.success) return routine;
            data.routine = routine.data;
          }
          if (target === 'diet' || target === 'both') {
            const diet = validateDiet(obj.diet);
            if (!diet.success) return diet;
            const shopping = validateShoppingList(obj.shopping_list);
            if (!shopping.success) return shopping;
            data.diet = diet.data;
            data.shoppingList = shopping.data;
          }
          return { success: true, data };
        },
      });
    } catch (err) {
      return aiErrorResponse('recalculate', err);
    }

    const weekStart = getWeekStartDate();

    // Desactivar plan(es) previo(s) + insertar el/los nuevo(s) atómicamente.
    await withTransaction(async (client) => {
      if (plan.routine) {
        await client.query(
          'UPDATE routines SET is_active = false, week_end_date = CURRENT_DATE WHERE user_id = $1 AND is_active = true',
          [userId]
        );
        await client.query(
          `INSERT INTO routines (user_id, week_start_date, routine_data, justificacion_progreso, is_active)
           VALUES ($1, $2, $3, $4, true)`,
          [userId, weekStart, JSON.stringify(plan.routine), plan.justificacion]
        );
      }

      if (plan.diet) {
        // Completa la lista de súper con TODOS los ingredientes del plan (la IA
        // suele omitir algunos al compilar la lista por separado).
        const completeList = completeShoppingList(plan.diet, plan.shoppingList ?? []);
        await client.query(
          'UPDATE diets SET is_active = false, week_end_date = CURRENT_DATE WHERE user_id = $1 AND is_active = true',
          [userId]
        );
        await client.query(
          `INSERT INTO diets (user_id, week_start_date, diet_data, shopping_list, justificacion_progreso, is_active)
           VALUES ($1, $2, $3, $4, $5, true)`,
          [userId, weekStart, JSON.stringify(plan.diet), JSON.stringify(completeList), plan.justificacion]
        );
      }
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    logError('POST /api/recalculate', err);
    return NextResponse.json(
      { error: 'No se pudo recalcular tu plan. Inténtalo de nuevo.' },
      { status: 500 }
    );
  }
}
