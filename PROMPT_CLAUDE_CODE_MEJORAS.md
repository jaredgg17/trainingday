# Training Day — Prompt de Mejoras para Claude Code
> Entrega este archivo a Claude Code. Implementa una fase a la vez y espera confirmación antes de continuar.

---

## CONTEXTO DEL PROYECTO

Eres un ingeniero fullstack experto trabajando en **Training Day**, una PWA de fitness personalizada construida con:
- **Next.js 16** (App Router, Server Actions, RSC)
- **PostgreSQL** vía `pg` Pool (sin ORM activo en runtime — queries raw con `pool.query`)
- **Framer Motion 12** (ya instalado)
- **TailwindCSS v4**
- **Groq SDK** (para lógica de IA, modelo `llama-3.3-70b-versatile` o similar)
- **canvas-confetti** (ya instalado)
- **lucide-react** para iconos
- NextAuth v5 para autenticación

### Arquitectura clave
- `src/app/dashboard/page.tsx` — RSC que carga todos los datos y pasa props a `DashboardTabs`
- `src/app/dashboard/actions.ts` — Server Actions (`'use server'`)
- `src/components/dashboard/WorkoutCard.tsx` — componente de rutina del día
- `src/components/dashboard/DashboardTabs.tsx` — shell de tabs del dashboard
- `src/types/dashboard.ts` — tipos TypeScript del dominio
- `src/types/index.ts` — tipos de perfil de usuario
- `src/lib/db.ts` — pool de PostgreSQL y helper `withTransaction`

### Tipos existentes relevantes
```typescript
// Exercise (en dashboard.ts)
interface Exercise {
  name: string;
  sets: number;
  reps: string;       // ej. "8-12"
  rest_seconds: number;
  notes?: string;
}

// WorkoutDay (en dashboard.ts)
interface WorkoutDay {
  name: string;
  focus: string;      // ej. "Pecho y Tríceps" — CLAVE para el mapa muscular
  duration_minutes: number;
  exercises: Exercise[];
}

// DailyLogData (en dashboard.ts)
interface DailyLogData {
  workout_completed: boolean;
  meals_completed: number;
  water_liters: number;
  completed_exercises: boolean[];
  missing_exercises_reason: string | null;
}
```

### Tabla `daily_logs` (PostgreSQL)
```sql
daily_logs(
  user_id, log_date, workout_completed BOOLEAN,
  meals_completed INT, water_glasses INT,
  completed_exercises JSONB, missing_exercises_reason TEXT
)
```

### Patrones de código que DEBES seguir
1. Server Actions en `actions.ts` siempre llaman `getAuthenticatedUserId()` primero
2. Al final de cada Server Action que muta datos: `revalidatePath('/dashboard')`
3. Componentes client con `'use client'`, data fetching solo en RSC o Server Actions
4. Estilos: dark mode siempre. Paleta: `slate-950` fondo, `slate-900` cards, `slate-800` inputs, `lime-400` acento principal, `cyan-500` acento secundario
5. No uses librerías externas que no estén ya en `package.json` sin pedirlo explícitamente

---

## ⚠️ REGLAS GENERALES
- Implementa **una fase a la vez**
- Al terminar cada fase, el código debe compilar sin errores TypeScript
- Mantén compatibilidad hacia atrás: no rompas ninguna feature existente
- Si necesitas instalar una librería nueva, avisa antes de hacerlo

---

---

# FASE 1 — Modo Enfoque + Mapa de Calor Muscular
> Sin cambios de base de datos. Solo frontend.

---

## FEATURE 1A: Modo Enfoque / Workout Timer

### Qué construir
Un overlay de pantalla completa que se activa cuando el usuario pulsa "Empezar Entrenamiento" en el WorkoutCard. Transforma la experiencia en un timer activo tipo gym, no un checklist pasivo.

### Comportamiento
1. El botón "Empezar Entrenamiento" (nuevo — distinto al actual "Finalizar Rutina") lanza el overlay
2. El overlay cubre toda la pantalla (`fixed inset-0 z-50`) con fondo `bg-slate-950`
3. Máquina de estados: `idle → exercise_active → rest → next_exercise → workout_complete`

### UI del overlay (de arriba a abajo)
```
[X cerrar]                          [Ejercicio 2 / 5]

  PRESS DE BANCA
  "Mantén los codos a 45°"
  
  ████████████ 3 × 8-12 reps
  
  [SERIE 1 ✓] [SERIE 2 ✓] [SERIE 3 →]   ← botones de serie

  ─────────── durante DESCANSO ───────────
  
       ⏱ Timer circular cyberpunk
       
    45s restantes
    
  [Saltar descanso →]

─────────────────────────────────────────
  [← Ejercicio anterior]   [Ejercicio siguiente →]
```

### Timer circular
- SVG circular con `stroke-dasharray` animado via Framer Motion
- Color: `stroke-cyan-500` que se va vaciando; último 10s cambia a `stroke-orange-400`
- Al llegar a 0: vibración via `navigator.vibrate(200)` (si disponible) + sonido

### Sonidos
- Usa `new Audio(...)` con archivos en `/public/sounds/`
- Crea 2 archivos de sonido placeholder: `rest-start.mp3` y `workout-done.mp3`
- Si no hay archivos de sonido, el timer funciona igual en silencio (no falla)

### Implementación
- Crea `src/components/dashboard/WorkoutFocusMode.tsx` (componente client)
- El componente recibe `workout: WorkoutDay` y `onComplete: (completedSeries: boolean[][]) => void`
- En `WorkoutCard.tsx` añade el botón "Empezar Entrenamiento" que muestra este overlay
- Al completar el entrenamiento desde el FocusMode, llama al `finalizeWorkout` existente
- El botón "Empezar Entrenamiento" solo aparece cuando `!isCompleted && !isRestDay`

### Props del componente
```typescript
interface WorkoutFocusModeProps {
  workout: WorkoutDay;
  onClose: () => void;
  onComplete: (completedExercises: boolean[]) => void;
}
```

---

## FEATURE 1B: Mapa de Calor Muscular

### Qué construir
Un SVG interactivo del cuerpo humano (vista frontal + dorsal) donde los grupos musculares entrenados HOY brillan en `cyan-500` / `lime-400`. A lo largo de la semana el mapa va iluminando más músculos.

### Lógica de mapeo
Crea un diccionario en `src/lib/muscle-map.ts`:

```typescript
// Mapea el campo WorkoutDay.focus a IDs de músculo en el SVG
export const FOCUS_TO_MUSCLES: Record<string, string[]> = {
  // Pecho
  'pecho': ['chest-left', 'chest-right'],
  'pecho y tríceps': ['chest-left', 'chest-right', 'tricep-left', 'tricep-right'],
  'pecho y hombros': ['chest-left', 'chest-right', 'shoulder-left', 'shoulder-right'],
  
  // Espalda
  'espalda': ['back-upper-left', 'back-upper-right', 'back-lower-left', 'back-lower-right'],
  'espalda y bíceps': ['back-upper-left', 'back-upper-right', 'bicep-left', 'bicep-right'],
  'espalda y trapecios': ['back-upper-left', 'back-upper-right', 'trap-left', 'trap-right'],
  
  // Piernas
  'piernas': ['quad-left', 'quad-right', 'hamstring-left', 'hamstring-right', 'glute-left', 'glute-right'],
  'piernas y glúteos': ['quad-left', 'quad-right', 'hamstring-left', 'hamstring-right', 'glute-left', 'glute-right'],
  'cuádriceps': ['quad-left', 'quad-right'],
  'isquiotibiales': ['hamstring-left', 'hamstring-right'],
  
  // Hombros y brazos
  'hombros': ['shoulder-left', 'shoulder-right', 'trap-left', 'trap-right'],
  'brazos': ['bicep-left', 'bicep-right', 'tricep-left', 'tricep-right'],
  'bíceps': ['bicep-left', 'bicep-right'],
  'tríceps': ['tricep-left', 'tricep-right'],
  
  // Core
  'core': ['abs', 'oblique-left', 'oblique-right'],
  'abdomen': ['abs', 'oblique-left', 'oblique-right'],
  
  // Cardio / Full body
  'cardio': ['quad-left', 'quad-right', 'chest-left', 'chest-right', 'abs'],
  'full body': ['chest-left', 'chest-right', 'back-upper-left', 'back-upper-right', 'quad-left', 'quad-right', 'abs'],
  'cuerpo completo': ['chest-left', 'chest-right', 'back-upper-left', 'back-upper-right', 'quad-left', 'quad-right', 'abs'],
  
  // Descanso
  'descanso': [],
};

export function getMusclesForFocus(focus: string): string[] {
  const key = focus.toLowerCase().trim();
  // Búsqueda exacta primero, luego búsqueda parcial
  if (FOCUS_TO_MUSCLES[key]) return FOCUS_TO_MUSCLES[key];
  for (const [k, muscles] of Object.entries(FOCUS_TO_MUSCLES)) {
    if (key.includes(k) || k.includes(key)) return muscles;
  }
  return [];
}
```

### SVG del cuerpo
Crea `src/components/dashboard/MuscleSVG.tsx`:
- Vista frontal y dorsal en el mismo componente (dos SVGs lado a lado)
- Cuerpo minimalista en `fill="#1e293b"` (slate-800) con bordes `stroke="#334155"`
- Músculos activos: `fill` animado de `#1e293b` a `#06b6d4` (cyan-500) con `drop-shadow` en cyan
- Músculos del día de hoy: intensidad alta (`opacity: 1`)
- Músculos de otros días de la semana completados: intensidad baja (`opacity: 0.4`, color `lime-400`)
- Usa Framer Motion para la animación del `fill` y el glow effect

### IDs de paths SVG requeridos
Vista frontal: `chest-left`, `chest-right`, `abs`, `oblique-left`, `oblique-right`, `shoulder-left`, `shoulder-right`, `bicep-left`, `bicep-right`, `quad-left`, `quad-right`

Vista dorsal: `back-upper-left`, `back-upper-right`, `back-lower-left`, `back-lower-right`, `trap-left`, `trap-right`, `tricep-left`, `tricep-right`, `hamstring-left`, `hamstring-right`, `glute-left`, `glute-right`, `calf-left`, `calf-right`

### Componente MuscleHeatMap
Crea `src/components/dashboard/MuscleHeatMap.tsx`:

```typescript
interface MuscleHeatMapProps {
  todayFocus: string;          // WorkoutDay.focus del día de hoy
  weekRoutineData: Record<string, unknown> | null;  // routineData completo
  completedDays: string[];     // ej. ['lunes', 'miercoles'] — días completados esta semana
}
```

### Dónde integrarlo
En `DashboardTabs.tsx`, dentro del tab `'today'`, justo debajo del `WorkoutCard` y antes de `NutritionCard`. Solo mostrar si `todayWorkout !== null && !isRestDay`.

---

---

# FASE 2 — Progresión de Cargas + Contrato Semanal
> Requiere nuevas tablas en PostgreSQL y nuevas Server Actions.

---

## SETUP DE BASE DE DATOS (ejecutar primero)

Crea `src/lib/migrations/phase2.sql` con el siguiente DDL:

```sql
-- Tabla: historial de pesos por ejercicio
CREATE TABLE IF NOT EXISTS exercise_weight_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  exercise_name   TEXT NOT NULL,
  weight_kg       DECIMAL(6,2),          -- NULL si es con peso corporal
  reps_achieved   INT NOT NULL,
  sets_completed  INT NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, log_date, exercise_name)
);
CREATE INDEX IF NOT EXISTS idx_ewl_user_exercise ON exercise_weight_logs(user_id, exercise_name, log_date DESC);

-- Tabla: contratos semanales
CREATE TABLE IF NOT EXISTS weekly_contracts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL,  -- siempre lunes
  goal_type       TEXT NOT NULL,  -- 'train_days' | 'water_streak' | 'meals_streak'
  goal_value      INT NOT NULL,   -- ej. 4 (días), 2 (litros/día), 4 (comidas/día)
  is_completed    BOOLEAN DEFAULT FALSE,
  evaluated_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, week_start_date)
);

-- Tabla: insignias del usuario
CREATE TABLE IF NOT EXISTS user_badges (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_type  TEXT NOT NULL,    -- 'weekly_contract' | 'streak_7' | 'streak_30' | 'pr_broken'
  badge_data  JSONB DEFAULT '{}',
  earned_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_badges_user ON user_badges(user_id, earned_at DESC);
```

**Importante:** Documenta en el README cómo correr esta migración. El proyecto usa pg directo sin ORM de migrations, así que crea un script `scripts/migrate-phase2.ts` que ejecute el SQL.

---

## FEATURE 2A: Progresión de Cargas Inteligente

### Nuevos tipos en `dashboard.ts`
```typescript
interface ExerciseWeightLog {
  exerciseName: string;
  weightKg: number | null;
  repsAchieved: number;
  setsCompleted: number;
  logDate: string;
}

interface ExerciseRecommendation {
  exerciseName: string;
  recommendedWeightKg: number | null;
  recommendedReps: number;
  lastWeightKg: number | null;
  lastRepsAchieved: number;
  isProgressionWeek: boolean;  // true si debe subir carga esta sesión
}
```

### Nuevas Server Actions en `actions.ts`

#### `logExerciseWeight`
```typescript
export async function logExerciseWeight(input: {
  exerciseName: string;
  weightKg: number | null;
  repsAchieved: number;
  setsCompleted: number;
}): Promise<{ success: boolean; error?: string }>
```
- Inserta o actualiza en `exercise_weight_logs` para `CURRENT_DATE`
- `ON CONFLICT (user_id, log_date, exercise_name) DO UPDATE`

#### `getExerciseHistory`
```typescript
export async function getExerciseHistory(
  exerciseNames: string[]
): Promise<ExerciseWeightLog[]>
```
- Devuelve la entrada más reciente de cada ejercicio para el usuario
- Query: `WHERE exercise_name = ANY($1) ORDER BY log_date DESC`

#### `getWeightRecommendations`
```typescript
export async function getWeightRecommendations(
  exercises: Exercise[]
): Promise<ExerciseRecommendation[]>
```
Lógica de progresión (sin necesitar IA, matemática simple):
- Si el usuario completó todas las series la última sesión → sube 2.5 kg (o +1 rep si es peso corporal)
- Si completó 2/3 series → mantiene el mismo peso
- Si completó menos de 2/3 → baja 2.5 kg (o -1 rep)
- Primera vez sin historial → `recommendedWeightKg: null`, `isProgressionWeek: false`

### UI en WorkoutCard
Dentro de cada ejercicio en la lista, añade debajo del nombre:
```
Press de Banca                          3×8-12   90s
  ┌─────────────────────────────────┐
  │  Última sesión: 60 kg × 8 reps  │  ← texto pequeño en slate-500
  │  [  60  ] kg  [  8  ] reps done │  ← inputs numéricos compactos
  └─────────────────────────────────┘
  ↑ Solo visibles cuando el workout está activo (expanded)
```

- Los inputs solo son editables cuando `!completed`
- Al presionar "Finalizar Rutina", también guarda los pesos via `logExerciseWeight`
- Modifica `finalizeWorkout` en `actions.ts` para aceptar los logs de peso opcionales, o crea una acción separada que se llame en paralelo

### Recomendación en la siguiente sesión
En la parte superior de cada ejercicio (como chip pequeño):
```
🔺 +2.5 kg recomendado esta sesión   ← cuando isProgressionWeek = true
✅ Mantén 60 kg                       ← cuando mismo peso
```

### Cómo cargar las recomendaciones
En `dashboard/page.tsx`, llama `getWeightRecommendations(todayWorkout.exercises)` si hay workout hoy y pasa las recomendaciones como prop a `DashboardTabs` → `WorkoutCard`.

---

## FEATURE 2B: Contrato Semanal

### Tipos de objetivos disponibles
```typescript
type ContractGoalType = 
  | 'train_days'     // entrenar X días esta semana
  | 'water_streak'   // tomar al menos X litros de agua cada día
  | 'meals_streak';  // completar X comidas por día

interface WeeklyContract {
  id: string;
  weekStartDate: string;  // lunes de la semana
  goalType: ContractGoalType;
  goalValue: number;
  isCompleted: boolean;
  currentProgress: number;  // calculado en runtime, no guardado
  evaluatedAt: string | null;
}
```

### Nuevas Server Actions

#### `getOrCreateWeeklyContract`
- Busca el contrato de la semana actual (lunes a domingo)
- Si no existe y es lunes, crea uno con un objetivo por defecto
- Si no existe y no es lunes, devuelve `null`
- Calcula `currentProgress` en base a `daily_logs` de la semana

#### `setWeeklyContract`
```typescript
export async function setWeeklyContract(input: {
  goalType: ContractGoalType;
  goalValue: number;
}): Promise<{ success: boolean; error?: string }>
```
- Solo permite crear/modificar si la semana actual no ha sido evaluada
- Reemplaza el contrato existente si ya hay uno esta semana

#### `evaluateWeeklyContract` (llamada automáticamente en el load del dashboard)
- Evalúa si se cumplió el objetivo basado en los `daily_logs` de la semana
- Si hoy es domingo o lunes de semana siguiente y el contrato no fue evaluado:
  - Revisa `daily_logs` de los 7 días
  - Si se cumplió: `is_completed = true`, inserta badge en `user_badges`
  - Marca `evaluated_at = NOW()`
- Devuelve `{ justCompleted: boolean }` para disparar la animación

### UI: WeeklyContractWidget
Crea `src/components/dashboard/WeeklyContractWidget.tsx`:

```
╔══════════════════════════════════════╗
║  📋 CONTRATO DE LA SEMANA            ║
║  Entrena 4 días esta semana          ║
║                                      ║
║  [██████░░]  3 / 4 días              ║
║                                      ║
║  Lun ✓  Mar ✓  Mie ✓  Jue ─         ║
║  Vie ─  Sab ─  Dom ─                 ║
╚══════════════════════════════════════╝
```

- Si aún no hay contrato (primer uso), muestra un selector de objetivo:
  ```
  ¿Cuál es tu objetivo esta semana?
  [Entrenar 3 días ▾]   [Confirmar]
  ```
- Si el contrato fue completado esta semana: mostrar con borde `lime-400` y badge "¡CUMPLIDO! 🏆"
- Usar `canvas-confetti` cuando `evaluateWeeklyContract` devuelve `justCompleted: true`

### Dónde integrarlo
En `DashboardTabs.tsx`, tab `'today'`, justo debajo del header de saludo y antes de los rings. Es el primer elemento que ve el usuario.

---

---

# FASE 3 — Compartir Logros

### Dependencia nueva (instalar)
```bash
npm install html-to-image
```

### Qué construir
Un botón que aparece cuando el usuario logra uno de estos eventos:
1. Completa los 3 anillos del día al 100% (workout + meals + water)
2. Rompe un PR de peso en un ejercicio (`isProgressionWeek && weightKg > lastWeightKg`)

### Componente ShareAchievementCard
Crea `src/components/dashboard/ShareAchievementCard.tsx`:

La tarjeta a capturar como imagen tiene este diseño (fondo negro, todo en neon):
```
┌─────────────────────────────────────┐
│  ⚡ TRAINING DAY                    │
│                                     │
│  HOY ROMPÍ MI RÉCORD                │
│  Press de Banca                     │
│  62.5 kg × 8 reps                   │
│  ─────────────────                  │
│  🔥 Racha: 7 días                   │
│  📅 Lunes 22 de Junio               │
│                                     │
│  trainingday.app/join               │
└─────────────────────────────────────┘
```

Estilos: `bg-black`, texto `text-white`, acento `text-cyan-400` o `text-lime-400`, border `border-cyan-500`

### Botón de compartir
```typescript
// Lógica de compartir
async function handleShare(achievementType: 'rings' | 'pr', data: AchievementData) {
  // 1. Capturar la tarjeta como imagen
  const dataUrl = await toPng(cardRef.current);
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], 'training-day.png', { type: 'image/png' });

  // 2. Intentar Web Share API (móvil)
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'Mi logro en Training Day' });
  } else {
    // Fallback: descargar imagen
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'training-day-achievement.png';
    a.click();
  }
}
```

### Animación del botón
Usa Framer Motion: el botón aparece con `scale: [0, 1.2, 1]` y `opacity: [0, 1]` cuando el logro ocurre. Botón con fondo gradiente cyan→lime y texto negro en bold.

### Dónde integrarlo
En `CelebrationOverlay.tsx` o dentro del tab `'today'` cuando se detecte el logro. El botón desaparece si el usuario ya compartió (guarda en `localStorage`).

---

## CHECKLIST DE ENTREGA POR FASE

### Fase 1 entregada cuando:
- [ ] `WorkoutFocusMode.tsx` compila y el timer funciona sin errores en móvil
- [ ] El overlay se abre y cierra correctamente desde WorkoutCard
- [ ] `MuscleHeatMap.tsx` muestra correctamente los músculos del día actual
- [ ] `muscle-map.ts` tiene el diccionario completo
- [ ] No hay errores de TypeScript (`tsc --noEmit` limpio)
- [ ] El dashboard existente sigue funcionando igual que antes

### Fase 2 entregada cuando:
- [ ] `scripts/migrate-phase2.ts` ejecuta el SQL sin errores
- [ ] Los inputs de peso en WorkoutCard guardan correctamente vía Server Action
- [ ] Las recomendaciones se calculan y muestran en el ejercicio correcto
- [ ] `WeeklyContractWidget.tsx` muestra el contrato, el progreso y los días
- [ ] `canvas-confetti` se dispara cuando el contrato se evalúa como completado
- [ ] No hay errores de TypeScript

### Fase 3 entregada cuando:
- [ ] El botón de compartir aparece correctamente ante los dos tipos de logro
- [ ] `html-to-image` captura la tarjeta sin errores en Chrome/Safari móvil
- [ ] Web Share API funciona en dispositivos compatibles
- [ ] Fallback de descarga funciona en desktop
- [ ] No hay errores de TypeScript
