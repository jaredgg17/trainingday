import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { withTransaction } from '@/lib/db';
import type { OnboardingFormData } from '@/app/onboarding/page';
import { onboardingSchema, firstZodError } from '@/lib/validation';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { generateValidatedPlan, aiErrorResponse } from '@/lib/ai';
import {
  validateRoutine,
  validateDiet,
  validateShoppingList,
  completeShoppingList,
  enforceDayOneTraining,
  dayKeyFor,
} from '@/lib/plan-validation';
import { getWeekStartDate } from '@/lib/dates';
import { connectFriendship, grantStreakFreeze, DISPLAY_ID_RE, INVITE_COOKIE } from '@/lib/league';
import { logError, logInfo } from '@/lib/logger';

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
El texto debe ser cálido, motivador y usar lenguaje cercano (tuteo latinoamericano). NO uses tecnicismos en exceso.`;
}

// Resolve "Otro" → custom text and return the effective preferences array
function resolvePreferences(data: OnboardingFormData): string[] {
  return data.dietaryPreferences.map((p) =>
    p === 'Otro' ? (data.dietaryCustom?.trim() || 'sin restricción específica') : p
  );
}

const DAY_LABELS_ES: Record<string, string> = {
  lunes: 'lunes', martes: 'martes', miercoles: 'miércoles',
  jueves: 'jueves', viernes: 'viernes', sabado: 'sábado', domingo: 'domingo',
};

function buildUserPrompt(data: OnboardingFormData, dayOneKey: string): string {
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

  // ── Contexto extendido (Fase 2). Campos sin elegir → 'no especificado'. ──
  const jobLabels: Record<string, string> = {
    sedentary: 'sedentario (escritorio)', light: 'moderado (de pie / camina)', active: 'activo (trabajo físico)',
  };
  const dietTypeLabels: Record<string, string> = {
    omnivore: 'omnívora', vegetarian: 'vegetariana', vegan: 'vegana', gluten_free: 'sin gluten', lactose_free: 'sin lactosa',
  };
  const equipmentLabels: Record<string, string> = {
    full_gym: 'gimnasio completo', dumbbells: 'mancuernas en casa', bodyweight: 'solo peso corporal',
  };
  const experienceLabels: Record<string, string> = {
    beginner: 'principiante (<1 año)', intermediate: 'intermedio (1-3 años)', advanced: 'avanzado (>3 años)',
  };
  const supplementLabels: Record<string, string> = {
    protein: 'proteína en polvo', creatine: 'creatina', multivitamin: 'multivitamínico', omega3: 'omega-3', none: 'ninguno',
  };
  const supplementsText = data.supplements.length
    ? data.supplements.map((s) => supplementLabels[s] ?? s).join(', ')
    : 'ninguno';
  const weeklyGoalContext =
    data.mainGoal === 'lose_weight' && data.weeklyWeightGoalKg
      ? `\n- Ritmo de pérdida objetivo: ${data.weeklyWeightGoalKg} kg/semana`
      : '';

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
- Trabajo: ${jobLabels[data.jobType] ?? 'no especificado'} · Sueño: ${data.sleepHours} h · Estrés: ${data.stressLevel}/5 · Comidas/día habitual: ${data.mealsPerDayHabit}
- Tipo de dieta: ${dietTypeLabels[data.dietType] ?? 'no especificada'} · Suplementos: ${supplementsText}
- Restricciones/alergias alimentarias: ${data.foodRestrictions || 'ninguna'}
- Equipamiento disponible: ${equipmentLabels[data.equipment] ?? 'no especificado'} · Experiencia: ${experienceLabels[data.experienceLevel] ?? 'no especificada'}
- Limitaciones físicas: ${data.physicalLimitations || 'ninguna'}${weeklyGoalContext}

INSTRUCCIONES DE CÁLCULO OBLIGATORIAS:
1. Calcula el TDEE con Mifflin-St Jeor usando los datos anteriores, luego aplica el ajuste de meta para obtener daily_calories.
2. Reparte daily_calories entre los 4 tiempos de comida de cada día de modo que breakfast + lunch + dinner + snack = daily_calories exactamente.
3. En el campo "name" de cada comida, describe el platillo de forma legible con gramajes exactos (gramos, mililitros o piezas con peso). Además, en el nuevo campo "ingredients", desglosa CADA ingrediente de esa comida como un objeto { "name": "...", "quantity": "..." } — esta lista es la que se usa para construir la lista de súper, así que debe incluir absolutamente todo lo que lleva el platillo, sin omitir condimentos ni acompañamientos.
4. Rutina: ${exerciseVolumeNote}
5. REGLA INQUEBRANTABLE — DÍA 1 SIN DESCANSO: el usuario crea su cuenta HOY, que es ${DAY_LABELS_ES[dayOneKey] ?? dayOneKey}. El día "${dayOneKey}" de la rutina es su día 1 y DEBE ser un día de entrenamiento real (con ejercicios y duration_minutes > 0). Está TERMINANTEMENTE PROHIBIDO asignar descanso (exercises: [] o duration_minutes: 0) a "${dayOneKey}". Coloca los días de descanso en cualquier otro día de la semana, nunca en "${dayOneKey}".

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
        "breakfast": { "name": "200g avena cocida + 2 huevos enteros (110g) + 250ml leche descremada", "calories": 450, "protein_g": 30, "carbs_g": 50, "fat_g": 12, "ingredients": [ { "name": "Avena tradicional", "quantity": "200g" }, { "name": "Huevo entero", "quantity": "2 piezas (110g)" }, { "name": "Leche descremada", "quantity": "250ml" } ] },
        "lunch": { "name": "180g pechuga de pollo a la plancha + 150g arroz blanco cocido + 200g brócoli al vapor", "calories": 600, "protein_g": 40, "carbs_g": 70, "fat_g": 15, "ingredients": [ { "name": "Pechuga de pollo", "quantity": "180g" }, { "name": "Arroz blanco", "quantity": "150g" }, { "name": "Brócoli", "quantity": "200g" } ] },
        "dinner": { "name": "150g salmón al horno + 200g camote cocido + 100g espinacas salteadas con 10ml aceite de oliva", "calories": 550, "protein_g": 38, "carbs_g": 55, "fat_g": 14, "ingredients": [ { "name": "Salmón", "quantity": "150g" }, { "name": "Camote", "quantity": "200g" }, { "name": "Espinacas", "quantity": "100g" }, { "name": "Aceite de oliva", "quantity": "10ml" } ] },
        "snack": { "name": "200g yogur griego natural + 30g nueces + 1 manzana mediana (150g)", "calories": 200, "protein_g": 12, "carbs_g": 25, "fat_g": 5, "ingredients": [ { "name": "Yogur griego natural", "quantity": "200g" }, { "name": "Nueces", "quantity": "30g" }, { "name": "Manzana", "quantity": "1 pieza (150g)" } ] }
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

    // 2. Rate limit por usuario (protege la cuota de Groq).
    const limited = enforceRateLimit(req, 'onboarding', { ...RATE_LIMITS.onboarding, userId });
    if (limited) return limited;

    // 3. Parse + validación con zod (saneo y topes de longitud incluidos).
    const rawBody = await req.json().catch(() => null);
    const parsed = onboardingSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const body: OnboardingFormData = parsed.data;

    // 4. Resolve "Otro" → custom text before persisting
    const effectivePrefs = resolvePreferences(body);
    const targetWeightLoss = body.targetWeightLoss ? parseFloat(body.targetWeightLoss) : null;

    // 5. Generate the plan and validate its math (retries the prompt once).
    //    El usuario es NUEVO: su "día 1" es el día en que crea la cuenta (hoy).
    const dayOneKey = dayKeyFor();
    let plan;
    try {
      plan = await generateValidatedPlan({
        context: 'onboarding',
        system: buildSystemPrompt(),
        user: buildUserPrompt(body, dayOneKey),
        // 8192 es el MÁXIMO de salida del modelo (llama-3.3-70b-versatile);
        // valores mayores -> Groq responde 400. Alcanza para los 7 días.
        maxTokens: 8192,
        validate: (raw) => {
          const obj = (raw ?? {}) as Record<string, unknown>;
          const routine = validateRoutine(obj.routine);
          if (!routine.success) return routine;
          const diet = validateDiet(obj.diet);
          if (!diet.success) return diet;
          const shopping = validateShoppingList(obj.shopping_list);
          if (!shopping.success) return shopping;
          const justificacion =
            typeof obj.justificacion_progreso === 'string' ? obj.justificacion_progreso.trim() : null;
          return {
            success: true,
            data: { routine: routine.data, diet: diet.data, shoppingList: shopping.data, justificacion },
          };
        },
      });
    } catch (err) {
      return aiErrorResponse('onboarding', err);
    }

    // 5b. Garantía determinista: un usuario nuevo NUNCA debe tener descanso en
    //     el día 1. Si la IA lo asignó pese al prompt, adelantamos al día de hoy
    //     la sesión más cercana (ya generada para su perfil) antes de guardar.
    const dayOne = enforceDayOneTraining(plan.routine, dayOneKey);
    if (dayOne.changed) {
      plan.routine = dayOne.routine;
      logInfo('onboarding/day-one', 'Día 1 era descanso; sesión reubicada', {
        userId,
        dayOneKey,
        movedFrom: dayOne.movedFrom,
      });
    }

    const weekStart = getWeekStartDate();

    // La lista de súper de la IA puede omitir ingredientes; la completamos con
    // TODOS los que aparecen en las 28 comidas del plan antes de persistir.
    const completeList = completeShoppingList(plan.diet, plan.shoppingList);

    // Invitación viral (Fase 4A-3): si el visitante llegó por /invite/[code],
    // la landing dejó el código en una cookie httpOnly. La conexión de amistad
    // se resuelve DENTRO de la transacción del onboarding (punto atómico).
    const rawInviteCode = req.cookies.get(INVITE_COOKIE)?.value ?? null;
    const inviteCode = rawInviteCode && DISPLAY_ID_RE.test(rawInviteCode) ? rawInviteCode : null;

    // 6. Persist profile + plan atómicamente (perfil, desactivar planes previos,
    //    insertar rutina y dieta, marcar onboarding completo). Si algo falla,
    //    se revierte todo y no queda estado inconsistente.
    const { routineId } = await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO user_profiles (
           user_id, age, gender, height_cm, weight_kg,
           activity_level, training_location, weekly_time_hours,
           main_goal, dietary_preferences, medical_restrictions, target_weight_loss,
           sleep_hours, stress_level, job_type, meals_per_day_habit,
           diet_type, food_restrictions, supplements, equipment,
           physical_limitations, experience_level, weekly_weight_goal_kg,
           consent_accepted_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
                   $13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23, NOW())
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
           sleep_hours = EXCLUDED.sleep_hours,
           stress_level = EXCLUDED.stress_level,
           job_type = EXCLUDED.job_type,
           meals_per_day_habit = EXCLUDED.meals_per_day_habit,
           diet_type = EXCLUDED.diet_type,
           food_restrictions = EXCLUDED.food_restrictions,
           supplements = EXCLUDED.supplements,
           equipment = EXCLUDED.equipment,
           physical_limitations = EXCLUDED.physical_limitations,
           experience_level = EXCLUDED.experience_level,
           weekly_weight_goal_kg = EXCLUDED.weekly_weight_goal_kg,
           consent_accepted_at = NOW(),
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
          body.sleepHours,
          body.stressLevel,
          body.jobType || null,
          body.mealsPerDayHabit,
          body.dietType || null,
          body.foodRestrictions || null,
          body.supplements ?? [],
          body.equipment || null,
          body.physicalLimitations || null,
          body.experienceLevel || null,
          body.weeklyWeightGoalKg ? parseFloat(body.weeklyWeightGoalKg) : null,
        ]
      );

      await client.query(
        'UPDATE routines SET is_active = false, week_end_date = CURRENT_DATE WHERE user_id = $1 AND is_active = true',
        [userId]
      );
      await client.query(
        'UPDATE diets SET is_active = false, week_end_date = CURRENT_DATE WHERE user_id = $1 AND is_active = true',
        [userId]
      );

      const routineResult = await client.query(
        `INSERT INTO routines (user_id, week_start_date, routine_data, justificacion_progreso, is_active)
         VALUES ($1, $2, $3, $4, true) RETURNING id`,
        [userId, weekStart, JSON.stringify(plan.routine), plan.justificacion]
      );

      await client.query(
        `INSERT INTO diets (user_id, week_start_date, diet_data, shopping_list, justificacion_progreso, is_active)
         VALUES ($1, $2, $3, $4, $5, true)`,
        [
          userId,
          weekStart,
          JSON.stringify(plan.diet),
          JSON.stringify(completeList),
          plan.justificacion,
        ]
      );

      // Nombre del usuario (Fase 1/2): se captura en el paso 1 del onboarding.
      const fullName = `${body.firstName} ${body.lastName}`.trim();
      await client.query(
        `UPDATE users SET
           onboarding_completed = true,
           first_name = COALESCE($2, first_name),
           last_name = COALESCE($3, last_name),
           name = COALESCE(name, $4),
           updated_at = NOW()
         WHERE id = $1`,
        [userId, body.firstName || null, body.lastName || null, fullName || null]
      );

      // Conexión de amistad por invitación + recompensa, en la MISMA transacción.
      if (inviteCode) {
        const inviterResult = await client.query('SELECT id FROM users WHERE display_id = $1', [
          parseInt(inviteCode, 10),
        ]);
        const inviterId = inviterResult.rows[0]?.id as string | undefined;
        if (inviterId && inviterId !== userId) {
          const connected = await connectFriendship(client, inviterId, userId, 'invite_link');
          if (connected) {
            // Ambos ganan 1 amuleto de racha (incentivo viral del link).
            await grantStreakFreeze(client, inviterId);
            await grantStreakFreeze(client, userId);
            logInfo('onboarding/invite', 'Amistad conectada vía link de invitación', {
              userId,
              inviterId,
            });
          }
        }
      }

      return { routineId: routineResult.rows[0].id as string };
    });

    const response = NextResponse.json({ success: true, routineId, weekStart });
    // La cookie de invitación ya cumplió su función (o era inválida): se borra.
    if (rawInviteCode) response.cookies.delete(INVITE_COOKIE);
    return response;
  } catch (err) {
    logError('POST /api/onboarding', err);
    return NextResponse.json(
      { error: 'No se pudo guardar tu plan. Inténtalo de nuevo.' },
      { status: 500 }
    );
  }
}
