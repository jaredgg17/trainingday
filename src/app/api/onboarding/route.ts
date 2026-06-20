import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import pool from '@/lib/db';
import groq, { GROQ_MODEL } from '@/lib/groq';
import type { OnboardingFormData } from '@/app/onboarding/page';

// Returns the Monday date of the current week as YYYY-MM-DD
function getWeekStartDate(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(now);
  monday.setDate(diff);
  return monday.toISOString().split('T')[0];
}

// Runs once per cold-start to ensure the column exists; safe to call repeatedly
async function ensureSchema(): Promise<void> {
  await pool.query(`
    ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS target_weight_loss NUMERIC
  `);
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
El texto debe ser cálido, motivador y usar lenguaje cercano (tuteo latinoamericano). NO uses tecnicismos en exceso.`;
}

// Resolve "Otro" → custom text and return the effective preferences array
function resolvePreferences(data: OnboardingFormData): string[] {
  return data.dietaryPreferences.map((p) =>
    p === 'Otro' ? (data.dietaryCustom?.trim() || 'sin restricción específica') : p
  );
}

function buildUserPrompt(data: OnboardingFormData): string {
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

  const effectivePrefs = resolvePreferences(data);
  const diet = effectivePrefs.length > 0
    ? effectivePrefs.join(', ')
    : 'sin restricciones alimentarias';

  const weightLossContext = data.mainGoal === 'lose_weight' && data.targetWeightLoss
    ? `\n- Objetivo de pérdida de peso: ${data.targetWeightLoss} kg`
    : '';

  const isHighActivity = ['moderate', 'active', 'very_active'].includes(data.activityLevel);
  const exerciseVolumeNote = isHighActivity
    ? 'OBLIGATORIO: mínimo 5–6 ejercicios por día de entrenamiento (compuestos + aislamiento).'
    : 'Genera rutinas de adaptación con 3–4 ejercicios por día de entrenamiento.';

  return `Crea un plan personalizado de entrenamiento y nutrición de 7 días para este usuario:
- Edad: ${data.age} años
- Género: ${data.gender}
- Estatura: ${data.heightCm} cm
- Peso actual: ${data.weightKg} kg
- Nivel de actividad: ${activityLabels[data.activityLevel] ?? data.activityLevel}
- Lugar de entrenamiento: ${data.trainingLocation === 'gym' ? 'gimnasio (acceso a máquinas y pesas libres)' : 'casa (sin equipo o con mancuernas básicas)'}
- Tiempo disponible por semana: ${data.weeklyTimeHours} horas
- Meta principal: ${goalLabels[data.mainGoal] ?? data.mainGoal}${weightLossContext}
- Preferencias alimentarias: ${diet}
- Restricciones médicas/lesiones: ${data.medicalRestrictions || 'ninguna'}

INSTRUCCIONES DE CÁLCULO OBLIGATORIAS:
1. Calcula el TDEE con Mifflin-St Jeor usando los datos anteriores, luego aplica el ajuste de meta para obtener daily_calories.
2. Reparte daily_calories entre los 4 tiempos de comida de cada día de modo que breakfast + lunch + dinner + snack = daily_calories exactamente.
3. En el campo "name" de cada comida, describe los ingredientes principales con gramajes exactos (gramos, mililitros o piezas con peso).
4. Rutina: ${exerciseVolumeNote}

Devuelve ÚNICAMENTE esta estructura JSON exacta (los 7 días deben estar presentes). Los textos de ejemplo son una guía de formato — reemplázalos con datos reales del usuario:

{
  "justificacion_progreso": "Tu plan está diseñado específicamente para... [3-5 párrafos explicando la progresión adaptativa, las calorías elegidas y qué esperar en las primeras semanas]",
  "routine": {
    "lunes": {
      "name": "Día de Pecho y Tríceps",
      "focus": "Pecho, Tríceps",
      "duration_minutes": 55,
      "exercises": [
        { "name": "Press de banca con barra", "sets": 4, "reps": "8-10", "rest_seconds": 90, "notes": "Mantén los omóplatos retraídos y la espalda apoyada" },
        { "name": "Press inclinado con mancuernas", "sets": 3, "reps": "10-12", "rest_seconds": 75, "notes": "Controla la bajada en 3 segundos" }
      ]
    },
    "martes": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "miercoles": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "jueves": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "viernes": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "sabado": { "name": "...", "focus": "...", "duration_minutes": 0, "exercises": [] },
    "domingo": { "name": "Descanso activo", "focus": "Descanso", "duration_minutes": 0, "exercises": [] }
  },
  "diet": {
    "daily_calories": 2000,
    "macros": { "protein_g": 150, "carbs_g": 200, "fat_g": 65 },
    "days": {
      "lunes": {
        "breakfast": { "name": "200g avena cocida + 2 huevos enteros (110g) + 250ml leche descremada", "calories": 450, "protein_g": 30, "carbs_g": 50, "fat_g": 12 },
        "lunch": { "name": "180g pechuga de pollo a la plancha + 150g arroz blanco cocido + 200g brócoli al vapor", "calories": 600, "protein_g": 40, "carbs_g": 70, "fat_g": 15 },
        "dinner": { "name": "150g salmón al horno + 200g camote cocido + 100g espinacas salteadas con 10ml aceite de oliva", "calories": 550, "protein_g": 38, "carbs_g": 55, "fat_g": 14 },
        "snack": { "name": "200g yogur griego natural + 30g nueces + 1 manzana mediana (150g)", "calories": 200, "protein_g": 12, "carbs_g": 25, "fat_g": 5 }
      },
      "martes": { "breakfast": {}, "lunch": {}, "dinner": {}, "snack": {} },
      "miercoles": { "breakfast": {}, "lunch": {}, "dinner": {}, "snack": {} },
      "jueves": { "breakfast": {}, "lunch": {}, "dinner": {}, "snack": {} },
      "viernes": { "breakfast": {}, "lunch": {}, "dinner": {}, "snack": {} },
      "sabado": { "breakfast": {}, "lunch": {}, "dinner": {}, "snack": {} },
      "domingo": { "breakfast": {}, "lunch": {}, "dinner": {}, "snack": {} }
    }
  },
  "shopping_list": [
    { "ingredient": "Pechuga de pollo", "quantity": "1.2kg", "category": "Proteínas", "checked": false },
    { "ingredient": "Avena tradicional", "quantity": "800g", "category": "Granos", "checked": false }
  ]
}
Las categorías del shopping_list deben ser exactamente una de: Proteínas, Verduras, Frutas, Granos, Lácteos, Grasas, Otros.`;
}

export async function POST(req: NextRequest) {
  try {
    // 1. Validate session
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }
    const userId = session.user.id;

    // 2. Parse body
    const body = (await req.json()) as OnboardingFormData;

    // 3. Server-side validation
    const required: (keyof OnboardingFormData)[] = [
      'age', 'gender', 'heightCm', 'weightKg',
      'activityLevel', 'trainingLocation', 'weeklyTimeHours',
      'mainGoal',
    ];
    for (const field of required) {
      if (!body[field]) {
        return NextResponse.json(
          { error: `Campo requerido faltante: ${field}` },
          { status: 400 }
        );
      }
    }
    if (body.mainGoal === 'lose_weight' && !body.targetWeightLoss) {
      return NextResponse.json(
        { error: 'Campo requerido faltante: targetWeightLoss' },
        { status: 400 }
      );
    }

    // 4. Ensure DB schema is up to date (idempotent)
    await ensureSchema();

    // 5. Resolve "Otro" → custom text before persisting
    const effectivePrefs = resolvePreferences(body);
    const targetWeightLoss = body.targetWeightLoss ? parseFloat(body.targetWeightLoss) : null;

    // 6. Save biometric profile (upsert)
    await pool.query(
      `INSERT INTO user_profiles (
         user_id, age, gender, height_cm, weight_kg,
         activity_level, training_location, weekly_time_hours,
         main_goal, dietary_preferences, medical_restrictions, target_weight_loss
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (user_id) DO UPDATE SET
         age = EXCLUDED.age,
         gender = EXCLUDED.gender,
         height_cm = EXCLUDED.height_cm,
         weight_kg = EXCLUDED.weight_kg,
         activity_level = EXCLUDED.activity_level,
         training_location = EXCLUDED.training_location,
         weekly_time_hours = EXCLUDED.weekly_time_hours,
         main_goal = EXCLUDED.main_goal,
         dietary_preferences = EXCLUDED.dietary_preferences,
         medical_restrictions = EXCLUDED.medical_restrictions,
         target_weight_loss = EXCLUDED.target_weight_loss,
         updated_at = NOW()`,
      [
        userId,
        parseInt(body.age),
        body.gender,
        parseFloat(body.heightCm),
        parseFloat(body.weightKg),
        body.activityLevel,
        body.trainingLocation,
        parseInt(body.weeklyTimeHours),
        body.mainGoal,
        effectivePrefs,
        body.medicalRestrictions || null,
        targetWeightLoss,
      ]
    );

    // 7. Mark onboarding as in progress
    await pool.query(
      'UPDATE users SET updated_at = NOW() WHERE id = $1',
      [userId]
    );

    // 8. Call Groq to generate plan
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: buildUserPrompt(body) },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.7,
      max_tokens: 4096,
    });

    const rawContent = completion.choices[0]?.message?.content;
    if (!rawContent) {
      throw new Error('Groq devolvió una respuesta vacía.');
    }

    // 9. Parse and validate AI response
    let aiPlan: {
      justificacion_progreso?: string;
      routine: Record<string, unknown>;
      diet: Record<string, unknown>;
      shopping_list: unknown[];
    };

    try {
      aiPlan = JSON.parse(rawContent);
    } catch {
      console.error('[Onboarding] Error parsing Groq JSON:', rawContent.slice(0, 500));
      throw new Error('La IA devolvió JSON inválido.');
    }

    if (!aiPlan.routine || !aiPlan.diet || !Array.isArray(aiPlan.shopping_list)) {
      throw new Error('La estructura del plan de IA es inválida.');
    }

    const justificacion = typeof aiPlan.justificacion_progreso === 'string'
      ? aiPlan.justificacion_progreso.trim()
      : null;

    const weekStart = getWeekStartDate();

    // 10. Deactivate previous plans (set week_end_date on currently active ones)
    await pool.query(
      'UPDATE routines SET is_active = false, week_end_date = CURRENT_DATE WHERE user_id = $1 AND is_active = true',
      [userId]
    );
    await pool.query(
      'UPDATE diets SET is_active = false, week_end_date = CURRENT_DATE WHERE user_id = $1 AND is_active = true',
      [userId]
    );

    // 11. Insert new routine
    const routineResult = await pool.query(
      `INSERT INTO routines (user_id, week_start_date, routine_data, justificacion_progreso, is_active)
       VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [userId, weekStart, JSON.stringify(aiPlan.routine), justificacion]
    );

    // 12. Insert new diet (with shopping list)
    await pool.query(
      `INSERT INTO diets (user_id, week_start_date, diet_data, shopping_list, justificacion_progreso, is_active)
       VALUES ($1, $2, $3, $4, $5, true)`,
      [
        userId,
        weekStart,
        JSON.stringify(aiPlan.diet),
        JSON.stringify(aiPlan.shopping_list),
        justificacion,
      ]
    );

    // 13. Mark onboarding as completed
    await pool.query(
      'UPDATE users SET onboarding_completed = true, updated_at = NOW() WHERE id = $1',
      [userId]
    );

    return NextResponse.json({
      success: true,
      routineId: routineResult.rows[0].id,
      weekStart,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error desconocido';
    console.error('[POST /api/onboarding]', err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
