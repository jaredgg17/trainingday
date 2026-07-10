# Training Day — Prompt: Anti-trampa de XP de Liga + Transparencia de Reglas
> Entrega este archivo a Claude Code. Depende de que la Fase 4A y 4B ya estén implementadas (confirmado: `friendships`, `weekly_xp_events`, `awardXpForToday`, `LeagueStandings.tsx`, `LeagueView.tsx`, `league-actions.ts`, `league.ts` ya existen en el repo). No es una fase nueva de la Liga, es un endurecimiento de la Fase 4B.

---

## CONTEXTO

Next.js 16 (App Router, Server Actions), PostgreSQL vía `pg` Pool (queries raw), `withTransaction` en `src/lib/db.ts`, Framer Motion 12, TailwindCSS v4, lucide-react. Dark mode: `slate-950` fondo, `lime-400` acento principal, `cyan-500` acento secundario.

### Reglas del codebase
1. Toda Server Action empieza con `getAuthenticatedUserId()`
2. `revalidatePath('/dashboard')` al final de cada mutación
3. Componentes client → `'use client'`
4. Migraciones idempotentes, numeradas después de las últimas existentes en `db/migrations/`
5. No instales librerías nuevas sin avisar

---

## El problema

Ahora mismo, `finalizeWorkout(completedExercises, missingReason)` en `src/app/dashboard/actions.ts` (líneas ~63-80) se puede llamar desde DOS caminos: el checklist simple (`commitFinalize()` en `WorkoutCard.tsx`, línea ~154) o el Modo Enfoque (`handleFocusComplete()`, línea ~163). Ambos otorgan el mismo XP de Liga (`awardXpForToday(pool, userId, 'workout', XP_RULES.workout)`) sin ninguna verificación de tiempo ni de camino — un usuario puede marcar todo y dar "Finalizar" en segundos. Vamos a corregir esto con 3 reglas + una capa de transparencia, para que el usuario honesto nunca se sienta engañado por el cambio.

---

## FEATURE 1: Sesión de Modo Enfoque con marca de tiempo en servidor

### Migración
```sql
-- Sesión de Modo Enfoque: se crea al pulsar "Empezar Entrenamiento", ANTES de
-- que el usuario haga nada. started_at lo pone el servidor (nunca el cliente,
-- así no se puede falsear el reloj). consumed_at evita reusar el mismo id.
CREATE TABLE IF NOT EXISTS workout_focus_sessions (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expected_minutes INTEGER NOT NULL,
  consumed_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_user ON workout_focus_sessions (user_id, started_at DESC);

-- Marca el primer registro de actividad del día (solo se pone la primera vez,
-- nunca se sobreescribe). Se usa para la heurística anti-speedrun de la Feature 3.
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS day_started_at TIMESTAMPTZ;
```

### Server Action nueva (`actions.ts`)
```typescript
export async function startFocusSession(expectedMinutes: number): Promise<{ sessionId: string }> {
  const userId = await getAuthenticatedUserId();
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO workout_focus_sessions (user_id, expected_minutes) VALUES ($1, $2) RETURNING id`,
    [userId, Math.max(1, expectedMinutes)]
  );
  return { sessionId: rows[0].id };
}
```

### `WorkoutCard.tsx` — llamar esto ANTES de abrir Modo Enfoque
En el botón "Empezar Entrenamiento" (línea ~436, `onClick={() => setShowFocus(true)}`), cámbialo para que sea async:
```typescript
async function handleStartFocus() {
  if (!workout) return;
  const { sessionId } = await startFocusSession(workout.duration_minutes);
  setFocusSessionId(sessionId);
  setShowFocus(true);
}
```
Agrega el estado `const [focusSessionId, setFocusSessionId] = useState<string | null>(null);` y usa `onClick={handleStartFocus}` en el botón.

---

## FEATURE 2: `finalizeWorkout` valida tiempo real y camino — el checklist ya NO otorga XP de Liga

Cambia la firma en `actions.ts` (líneas ~63-80):

```typescript
export async function finalizeWorkout(
  completedExercises: boolean[],
  missingReason: string | null,
  focusSessionId?: string | null
): Promise<{ leagueXpAwarded: boolean; reason?: 'no_focus_mode' | 'too_short' | 'too_fast' }> {
  const userId = await getAuthenticatedUserId();

  // La racha/anillo personal SIEMPRE se guarda, sin importar el camino o el
  // tiempo — nunca castigamos el progreso personal, solo el XP competitivo.
  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, workout_completed, completed_exercises, missing_exercises_reason, day_started_at)
     VALUES ($1, CURRENT_DATE, true, $2::jsonb, $3, NOW())
     ON CONFLICT (user_id, log_date) DO UPDATE SET
       workout_completed = true,
       completed_exercises = $2::jsonb,
       missing_exercises_reason = $3,
       day_started_at = COALESCE(daily_logs.day_started_at, NOW())`,
    [userId, JSON.stringify(completedExercises), missingReason ?? null]
  );

  // Sin sesión de Modo Enfoque → nunca cuenta para la Liga (Feature 2).
  if (!focusSessionId) {
    revalidatePath('/dashboard');
    return { leagueXpAwarded: false, reason: 'no_focus_mode' };
  }

  const session = await pool.query<{ started_at: Date; expected_minutes: number; consumed_at: Date | null }>(
    `SELECT started_at, expected_minutes, consumed_at FROM workout_focus_sessions
     WHERE id = $1 AND user_id = $2`,
    [focusSessionId, userId]
  );
  const s = session.rows[0];

  // Sesión inexistente o ya usada (evita reintentos/replay del mismo id) → igual que no tener sesión.
  if (!s || s.consumed_at) {
    revalidatePath('/dashboard');
    return { leagueXpAwarded: false, reason: 'no_focus_mode' };
  }

  await pool.query(`UPDATE workout_focus_sessions SET consumed_at = NOW() WHERE id = $1`, [focusSessionId]);

  const elapsedMinutes = (Date.now() - new Date(s.started_at).getTime()) / 60_000;
  const THRESHOLD_RATIO = 0.6; // al menos 60% del tiempo estimado de la rutina
  if (elapsedMinutes < s.expected_minutes * THRESHOLD_RATIO) {
    revalidatePath('/dashboard');
    return { leagueXpAwarded: false, reason: 'too_short' };
  }

  const result = await awardXpForToday(pool, userId, 'workout', XP_RULES.workout);
  revalidatePath('/dashboard');
  return { leagueXpAwarded: result.awarded, reason: result.awarded ? undefined : 'too_fast' };
}
```

### Actualiza los dos llamadores en `WorkoutCard.tsx`
- `commitFinalize()` (checklist, línea ~154): sigue llamando `finalizeWorkout(checked, missingReason)` **sin** `focusSessionId` (nunca lo tuvo, es el camino sin verificación — por diseño nunca da XP de Liga)
- `handleFocusComplete()` (línea ~163): ahora pasa el `focusSessionId` guardado en estado: `finalizeWorkout(completedExercises, allDone ? null : '...', focusSessionId)`, y limpia `setFocusSessionId(null)` después
- En ambos casos, captura el resultado (`{ leagueXpAwarded, reason }`) para la Feature 4 (toast)

`markWorkoutComplete()` (sin argumentos, actualmente sin llamadores activos en el código): si en el futuro se vuelve a usar, debe tratarse igual que "sin sesión" — nunca otorga XP de Liga. Dejar una nota/comentario en la función indicándolo, no hace falta tocar más.

---

## FEATURE 3: Heurística anti-"speedrun" dentro de `awardXpForToday`

Este es el chokepoint único que ya usan `finalizeWorkout`, `updateWaterLiters` y `awardMacroXpForToday` (ver `src/lib/league.ts`) — un solo cambio aquí protege los 4 tipos de XP.

Cambia la firma y lógica en `src/lib/league.ts`:

```typescript
const SPEEDRUN_WINDOW_MINUTES = 3;
const SPEEDRUN_MIN_TYPES_TO_FLAG = 2;

export async function awardXpForToday(
  executor: QueryExecutor,
  userId: string,
  xpType: XpEventType,
  amount: number
): Promise<{ awarded: boolean; reason?: 'too_fast' }> {
  try {
    const now = new Date();
    const today = localYmd(now);

    const [dayRow, countRow] = await Promise.all([
      executor.query<{ day_started_at: Date | null }>(
        `SELECT day_started_at FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
        [userId]
      ),
      executor.query<{ count: string }>(
        `SELECT COUNT(DISTINCT xp_type) AS count FROM weekly_xp_events WHERE user_id = $1 AND event_date = $2`,
        [userId, today]
      ),
    ]);

    const dayStartedAt = dayRow.rows[0]?.day_started_at;
    const typesSoFar = Number(countRow.rows[0]?.count ?? 0);

    // Si ya se ganaron 2+ tipos de XP hoy Y el primer registro de actividad del
    // día fue hace menos de 3 minutos, esto huele a "hacer todo de golpe" →
    // no se otorga más XP de Liga hoy (el dato base ya se guardó igual).
    if (dayStartedAt && typesSoFar >= SPEEDRUN_MIN_TYPES_TO_FLAG) {
      const elapsedMs = now.getTime() - new Date(dayStartedAt).getTime();
      if (elapsedMs < SPEEDRUN_WINDOW_MINUTES * 60_000) {
        return { awarded: false, reason: 'too_fast' };
      }
    }

    const insert = await executor.query(
      `INSERT INTO weekly_xp_events (user_id, week_start_date, event_date, xp_type, xp_amount)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, event_date, xp_type) DO NOTHING`,
      [userId, getWeekStartDate(now), today, xpType, amount]
    );
    return { awarded: (insert.rowCount ?? 0) > 0 };
  } catch (err) {
    logError('awardXpForToday', err);
    return { awarded: false };
  }
}
```

### Propaga `day_started_at` en TODOS los `INSERT ... ON CONFLICT DO UPDATE` de `daily_logs`
Agrega `day_started_at = COALESCE(daily_logs.day_started_at, NOW())` al `SET` de cada uno de estos, en `actions.ts` (además del de `finalizeWorkout` ya mostrado arriba):
- `markWorkoutComplete` (línea ~52-59)
- `updateWaterLiters` (línea ~86-93)
- `updateMealsCompleted` (línea ~101-107)

Y actualiza los llamadores de `awardXpForToday` que no capturan el resultado (`markWorkoutComplete`, `updateWaterLiters`, dentro de `awardMacroXpForToday`) para que sigan funcionando — no necesitan usar el `reason`, pero deben adaptarse al nuevo tipo de retorno (ya no es `Promise<void>`).

---

## FEATURE 4: Transparencia — reglas de Liga + aviso en el momento exacto

### Modal "Reglas de Liga" (`src/components/dashboard/FairPlayInfoModal.tsx`, nuevo)
- Reutiliza `useDialog` (`src/hooks/useDialog.ts`) para el manejo de foco/Escape, igual que otros modales existentes
- Contenido: tabla de `XP_RULES` (usa `XP_ACTION_LABELS` ya existente en `league.ts`) + un párrafo de reglas claras:
  > "El XP de entrenamiento solo se otorga completando tu rutina desde el Modo Enfoque, dedicando al menos el 60% del tiempo estimado de la sesión. El checklist rápido sigue guardando tu racha personal, pero no cuenta para la Liga. Si completas varias metas del día en muy poco tiempo, ese XP tampoco se otorga — queremos que la competencia sea justa para todos."
- Ícono (i) (`Info` de lucide-react) junto al encabezado "Tu Liga" en `LeagueStandings.tsx` (donde ya está el timer/`Timer` icon) que abre este modal en cualquier momento
- Auto-abrir una sola vez: usa `localStorage` (`td_seen_fair_play_info`) — si no existe, ábrelo automáticamente al montar `LeagueStandings.tsx` y márcalo como visto. Es una simplificación válida para v1 (no sincroniza entre dispositivos); si más adelante se quiere persistencia real, se movería a una columna en `users`.

### Toast inline al finalizar entrenamiento (`WorkoutCard.tsx`)
Reutiliza el mismo patrón que ya existe en `LeagueView.tsx` (`shareToast`: estado local + `setTimeout` para ocultar, línea ~129/145/271). Agrega un estado equivalente en `WorkoutCard.tsx`:
```typescript
const [xpToast, setXpToast] = useState<string | null>(null);
```
Después de que `finalizeWorkout(...)` resuelve en `commitFinalize()` y `handleFocusComplete()`, según el resultado:
- `reason === 'no_focus_mode'`: no muestres nada (el usuario nunca pasó por Modo Enfoque, no lo esperaba de todas formas — evita ruido)
- `reason === 'too_short'`: `"Tu entrenamiento se guardó para tu racha, pero no sumó XP de Liga: la sesión fue más corta de lo esperado."`
- `reason === 'too_fast'`: `"Tu progreso de hoy se guardó, pero no sumó XP de Liga por hacerse muy rápido. Dale su tiempo a cada meta para que cuente."`
- Si `leagueXpAwarded === true`: opcionalmente un toast positivo corto `"+50 XP de Liga"` (mismo estilo que ya usan para otros logros)

Estilo del toast: mismo `rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold` que `shareToast`, con el color de texto en `text-cyan-400` para los avisos de "no otorgado" (neutral, no rojo/alarmante) y `text-lime-400` para el positivo.

---

## Checklist de verificación
- [ ] El checklist simple (sin Modo Enfoque) sigue guardando la racha personal, pero nunca otorga XP de Liga
- [ ] Completar el Modo Enfoque en menos del 60% del tiempo estimado no otorga XP de Liga (pero sí la racha)
- [ ] Reusar el mismo `focusSessionId` una segunda vez no otorga XP de nuevo
- [ ] Ganar 2+ tipos de XP en menos de 3 minutos desde el primer registro del día bloquea el XP adicional de ese día
- [ ] El modal de Reglas de Liga se muestra una sola vez automáticamente y se puede reabrir con el ícono (i)
- [ ] El toast explica claramente por qué no se otorgó XP cuando corresponde, sin tono acusatorio
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente se rompe (Fase 4A, 4B, Reto de Descanso, checklist normal de entrenamiento)
