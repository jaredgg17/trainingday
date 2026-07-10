# Training Day — Prompt Liga Social — FASE 4B (Clasificación de Liga / XP semanal)
> Entrega este archivo a Claude Code. Es la SEGUNDA fase de la Liga Social — la Fase 4A (agregar amigos, tab "Liga", feed, amuletos) **ya está implementada**. No la reconstruyas, solo reutilízala. La Fase 4C (podio animado, premios, cierre de semana) es un prompt separado que viene después de esta.

---

## CONTEXTO DEL PROYECTO

Eres un ingeniero fullstack experto trabajando en **Training Day**, PWA de fitness con:
- **Next.js 16** (App Router, Server Actions, RSC)
- **PostgreSQL** vía `pg` Pool, queries raw, sin ORM. Pool y `withTransaction` en `src/lib/db.ts`
- **Framer Motion 12**, **TailwindCSS v4**, **lucide-react**

### Paleta (dark mode siempre)
`slate-950` fondo · `slate-900` cards · `slate-800` inputs · `lime-400` acento principal · `cyan-500` acento secundario

### Reglas del codebase (OBLIGATORIAS)
1. Toda Server Action muta-datos empieza llamando a `getAuthenticatedUserId()` (patrón ya existente en `src/app/dashboard/actions.ts`)
2. Al final de cada Server Action que muta: `revalidatePath('/dashboard')`
3. Componentes client → `'use client'`; data fetching solo en RSC o Server Actions
4. No instales librerías nuevas sin avisar antes
5. Migraciones SQL: idempotentes (`CREATE TABLE IF NOT EXISTS`), siguiendo el estilo de `db/migrations/000X_*.sql`
6. Todo texto de UI en español, tono directo (igual que el resto de la app)

### Piezas YA EXISTENTES de la Fase 4A que debes reutilizar (no reinventar)
- Tabla `friendships` (`requester_id`, `addressee_id`, `status` `'pending'|'accepted'`, `source`)
- `src/app/dashboard/league-actions.ts` — ya tiene `listFriends()`, `sendFriendRequestByCode()`, etc. Agrega las funciones nuevas de esta fase ahí mismo.
- Tab **"Liga"** ya existe en `DashboardTabs.tsx`, con el feed de amigos
- `getAuthenticatedUserId()` en `actions.ts`

### Piezas del resto del codebase que debes reutilizar
- **Patrón de evaluación lazy** (`weekly_contracts` en `src/app/dashboard/actions.ts`, líneas ~684-810): nada de cron jobs. Se evalúa/calcula al cargar el dashboard comparando fechas con `getMondayOf()` / `getWeekStartDate()` de `src/lib/dates.ts`. Sigue este mismo patrón aquí.
- **`WATER_DAY_THRESHOLD_GLASSES`** y **`MEALS_DAY_THRESHOLD`** en `src/lib/contracts.ts` — reutiliza estas constantes, no inventes nuevos umbrales.
- **`computeStreak(rows, today)`** en `src/lib/dates.ts` — para el bono de racha.
- **`ringState()`** y tipo `MacroTotals` en `src/lib/food.ts` — para el cálculo de XP de macros (ver Feature 4B-2, tiene un matiz importante).

---

## Alcance de esta fase
Tabla de clasificación semanal estilo Duolingo, pero **sin divisiones ni ascenso/descenso** — la liga aquí es tu grupo de amigos agregados en la Fase 4A (grupos chicos, no matchmaking masivo tipo Duolingo). Se ranquea a ti + tus amigos aceptados por XP acumulado esta semana (lunes 00:00 → domingo 23:59). Sin cron: se calcula al vuelo, igual que `weekly_contracts`.

**NO incluye** (va en el siguiente prompt, Fase 4C): cierre de semana con podio animado/confeti, tarjeta de campeón compartible, borde animado Top 3, ni el amuleto como premio por terminar Top 3.

---

## FEATURE 4B-1: Esquema de base de datos — eventos de XP

Antes de escribir la migración, revisa qué migraciones ya existen en `db/migrations/` y nómbrala con el siguiente número correlativo idempotente (ej. `0010_liga_xp.sql` o el que corresponda):

```sql
-- Eventos de XP, append-only (nunca se actualiza una fila, solo se inserta).
-- El total semanal se calcula agregando, igual que weekly_contracts se evalúa
-- comparando week_start_date con getMondayOf() — sin cron.
CREATE TABLE IF NOT EXISTS weekly_xp_events (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL,     -- lunes de la semana (getWeekStartDate())
  event_date      DATE NOT NULL,     -- día concreto que generó el XP
  xp_type         TEXT NOT NULL,     -- 'workout' | 'macros' | 'water' | 'streak_bonus'
  xp_amount       INTEGER NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Cada tipo de evento cuenta 1 sola vez por día por usuario (evita XP duplicado
  -- si el usuario actualiza el mismo dato varias veces, ej. reescribe el agua).
  UNIQUE (user_id, event_date, xp_type)
);
CREATE INDEX IF NOT EXISTS idx_xp_events_week ON weekly_xp_events (user_id, week_start_date);
```

Añade tipos en `src/types/dashboard.ts`: `XpEventType = 'workout' | 'macros' | 'water' | 'streak_bonus'`, `LeagueStanding { userId, name, avatarUrl, weeklyXp, isCurrentUser }`.

---

## FEATURE 4B-2: Reglas de XP y puntos de enganche

Crea `src/lib/league.ts` (funciones puras, mismo estilo que `src/lib/contracts.ts`):

```typescript
export const XP_RULES = {
  workout: 50,        // entrenamiento del día completado
  macros: 30,         // día sin pasarte de ningún macro (ver definición abajo)
  water: 20,           // meta de agua cumplida (≥ 2.0 L)
  streak_bonus: 5,     // por cada día consecutivo de racha activa
} as const;
```

**Definición exacta de "macros" (importante, no es literalmente `ringState === 'ok'`)**: en `src/lib/food.ts`, `ringState()` devuelve `'ok'` cuando el consumo está **por debajo** del 85% del objetivo (o sea "vas bien, no te has pasado"), no cuando "llenaste el anillo". Cerrar el anillo de XP debe significar: completaste tus comidas del día (`meals_completed >= MEALS_DAY_THRESHOLD`, constante ya existente en `contracts.ts`) **Y** ninguno de los 3 macros (proteína/carbos/grasa) terminó el día en estado `'over'`. Implementa una función `earnedMacroXp(consumed: MacroTotals, target: MacroTotals, mealsCompleted: number): boolean` en `league.ts` que combine ambas condiciones, reutilizando `ringState` de `food.ts`.

Inserta el evento de XP (vía `INSERT ... ON CONFLICT (user_id, event_date, xp_type) DO NOTHING`, para que sea idempotente) en estos puntos existentes de `src/app/dashboard/actions.ts`:
- `markWorkoutComplete` / `finalizeWorkout` → `xp_type = 'workout'`, `+50`
- `updateWaterLiters`: cuando el valor nuevo cruza el umbral `WATER_DAY_THRESHOLD_GLASSES` (de `contracts.ts`) → `xp_type = 'water'`, `+20`
- `updateMealsCompleted` (y donde se registran food logs de Aperitivos): recalcula `earnedMacroXp` con los macros del día → `xp_type = 'macros'`, `+30`
- Bono de racha: evalúalo de forma lazy al cargar el dashboard (`src/app/dashboard/page.tsx`, junto a donde ya se llama `computeStreak`) — si el streak de hoy es `>= 1`, inserta `xp_type = 'streak_bonus'`, `+5` para el día de hoy (con el mismo `ON CONFLICT DO NOTHING`, así nunca se duplica aunque se recargue la página muchas veces)

---

## FEATURE 4B-3: Clasificación y timer

### Server Action (en `league-actions.ts`, junto a las de la Fase 4A)
`getLeagueStandings(): Promise<LeagueStanding[]>`:
```sql
SELECT u.id, u.name, u.avatar_url, COALESCE(SUM(x.xp_amount), 0) AS weekly_xp
FROM users u
LEFT JOIN weekly_xp_events x
  ON x.user_id = u.id AND x.week_start_date = $1
WHERE u.id = $2  -- yo
   OR u.id IN (SELECT amigos aceptados, misma query que ya usa listFriends())
GROUP BY u.id
ORDER BY weekly_xp DESC, u.name ASC
```
`$1` = `getWeekStartDate()` de `src/lib/dates.ts`. Marca `isCurrentUser` comparando con `getAuthenticatedUserId()`.

### UI — `src/components/dashboard/LeagueStandings.tsx`
Sub-vista dentro de la tab "Liga" que ya existe de la Fase 4A. Agrega sub-tabs **"Amigos"** (el feed que ya existe) / **"Clasificación"** (esta vista nueva), reutilizando el patrón de tabs que ya usa `DashboardTabs.tsx`.

- Encabezado: "Tu Liga" + timer de texto tipo "Termina en 2d 14h" calculado en cliente a partir de `getMondayOf(new Date())` + 7 días menos `Date.now()`, actualizado cada minuto con `setInterval`
- Lista ordenada por XP descendente:
  - Posiciones 1-3: ícono de medalla (🥇🥈🥉, o `lucide-react` `Medal`/`Trophy` coloreado) a la izquierda del rango numérico
  - Avatar + nombre
  - XP en negrita, alineado a la derecha (`font-bold text-lime-400`)
  - Si `isCurrentUser`: fila resaltada con fondo `bg-lime-400/10` y borde `border-lime-400/40`
- Si el usuario no tiene amigos agregados todavía: estado vacío invitando a ir a la sub-tab "Amigos" a agregar alguien

---

## Checklist de verificación antes de dar por terminada la Fase 4B
- [ ] XP se otorga exactamente una vez por tipo por día (recargar la página no duplica puntos)
- [ ] La clasificación solo incluye amigos con `status='accepted'` + el propio usuario
- [ ] El timer cuenta correctamente hasta el domingo 23:59 y se reinicia el lunes
- [ ] Fila propia resaltada visualmente en la lista
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente se rompe (contratos semanales, badges, feed de amigos de la Fase 4A, etc.)
