# Training Day — Prompt: Reto de Recuperación Activa + Cofre de Descanso
> Entrega este archivo a Claude Code. Depende de que la **Fase 4A** (amigos, amuletos de racha) y la **Fase 4B** (XP semanal, `weekly_xp_events`, `XP_RULES`) ya estén implementadas — reutilízalas, no las reconstruyas. Esto NO es parte de la Fase 4C (podio/premios) todavía, aunque el sistema de "marcos de perfil" que se crea aquí debe quedar listo para que la Fase 4C lo reutilice después (ver nota al final).

---

## CONTEXTO

Eres un ingeniero fullstack experto en **Training Day**, PWA de fitness con Next.js 16 (App Router, Server Actions, RSC), PostgreSQL vía `pg` Pool (queries raw, sin ORM), Framer Motion 12, TailwindCSS v4, lucide-react, `canvas-confetti` (ya instalado). Dark mode siempre: `slate-950` fondo, `slate-900` cards, `slate-800` inputs, `lime-400` acento principal, `cyan-500` acento secundario.

### Piezas YA EXISTENTES que debes reutilizar
- **`isRestDay`**: en `src/app/dashboard/page.tsx` y `src/components/dashboard/WorkoutCard.tsx` ya se calcula como `!workout || workout.exercises.length === 0`. Usa exactamente esta misma condición server-side para validar el reto (nunca confíes en un flag que mande el cliente).
- **`WorkoutFocusMode.tsx`**: componente ya existente que recibe `{ workout: WorkoutDay, onClose, onComplete }` y muestra el timer circular cyberpunk con series/descanso. Se reutiliza tal cual para la rutina de estiramientos — solo se le pasa un `WorkoutDay` sintético en vez del de la IA.
- **`weekly_xp_events`, `XP_RULES`, `getWeekStartDate()`** de la Fase 4B (`src/lib/league.ts`, `src/lib/dates.ts`) — el XP de este reto se inserta en la misma tabla, mismo mecanismo idempotente `ON CONFLICT (user_id, event_date, xp_type) DO NOTHING`.
- **`streak_freeze_items`** de la Fase 4A (`INSERT ... ON CONFLICT (user_id) DO UPDATE SET quantity = quantity + 1`) — el amuleto que puede salir del cofre usa este mismo inventario, no crea uno nuevo.
- **Sección "Descanso Total" en `WorkoutCard.tsx`** (líneas ~238-253): ya existe el bloque que se muestra en día de descanso. El reto nuevo se agrega DENTRO de ese mismo bloque, no en un lugar aparte.

### Reglas del codebase (OBLIGATORIAS)
1. Toda Server Action empieza llamando a `getAuthenticatedUserId()`
2. Al final de cada Server Action que muta: `revalidatePath('/dashboard')`
3. Componentes client → `'use client'`
4. No instales librerías nuevas sin avisar antes
5. Migraciones SQL idempotentes, numeradas después de las últimas existentes
6. Todo texto de UI en español

---

## El problema que resuelve

En día de descanso el usuario no puede ganar el XP de entrenamiento (+50 de `XP_RULES.workout`), lo que lo deja en desventaja injusta contra amigos que sí entrenan ese día. La solución: un reto corto de recuperación activa que da el mismo XP que un entrenamiento normal, más un cofre de premio sorpresa que **nunca puede decidir un empate en la liga** (los premios grandes son cosméticos/utilidad, no XP).

---

## FEATURE 1: Esquema de base de datos

Crea la migración correspondiente (revisa el último número en `db/migrations/` y continúa la numeración):

```sql
-- Marca que el usuario completó el reto de recuperación activa ese día.
-- Idempotente: si ya existe la fila, no se repite el XP.
CREATE TABLE IF NOT EXISTS recovery_challenge_completions (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_date DATE NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, challenge_date)
);

-- Log de aperturas del cofre de descanso. Una apertura por usuario por día.
CREATE TABLE IF NOT EXISTS chest_openings (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  open_date     DATE NOT NULL,
  reward_type   TEXT NOT NULL,       -- 'none' | 'xp' | 'streak_freeze' | 'frame'
  reward_detail JSONB NOT NULL DEFAULT '{}', -- ej. { "xpAmount": 4 } o { "frameKey": "neon_cyan" }
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, open_date)
);

-- Catálogo estático de marcos de perfil cosméticos (bordes animados de avatar).
-- Se siembra una sola vez con INSERT ... ON CONFLICT DO NOTHING.
CREATE TABLE IF NOT EXISTS profile_frames (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  frame_key      TEXT UNIQUE NOT NULL,   -- 'bronze_classic' | 'neon_cyan' | 'lime_fire' | 'hologram'
  name           TEXT NOT NULL,          -- "Marco de Fuego Lima"
  gradient_classes TEXT NOT NULL,        -- clases Tailwind del gradiente, ej. "from-lime-400 via-orange-400 to-lime-300"
  rarity         TEXT NOT NULL DEFAULT 'common' -- 'common' | 'rare' | 'epic'
);

INSERT INTO profile_frames (frame_key, name, gradient_classes, rarity) VALUES
  ('bronze_classic', 'Marco de Bronce', 'from-orange-700 via-amber-600 to-orange-400', 'common'),
  ('neon_cyan', 'Marco Neón Cyan', 'from-cyan-300 via-cyan-500 to-slate-200', 'common'),
  ('lime_fire', 'Marco de Fuego Lima', 'from-lime-400 via-orange-400 to-lime-300', 'rare'),
  ('hologram', 'Marco Holográfico', 'from-fuchsia-400 via-cyan-400 to-lime-300', 'epic')
ON CONFLICT (frame_key) DO NOTHING;

-- Marcos que el usuario ya desbloqueó.
CREATE TABLE IF NOT EXISTS user_unlocked_frames (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  frame_id    UUID NOT NULL REFERENCES profile_frames(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, frame_id)
);

-- Marco actualmente equipado (NULL = sin marco).
ALTER TABLE users ADD COLUMN IF NOT EXISTS active_frame_id UUID REFERENCES profile_frames(id);
```

Añade tipos en `src/types/dashboard.ts`: `ProfileFrame { id, frameKey, name, gradientClasses, rarity }`, `ChestReward { type: 'none' | 'xp' | 'streak_freeze' | 'frame'; xpAmount?: number; frame?: ProfileFrame }`.

---

## FEATURE 2: Rutina de estiramientos (contenido estático)

Crea `src/lib/recovery-routine.ts` con una rutina fija de movilidad (no generada por IA, igual para todos en v1):

```typescript
import type { WorkoutDay } from '@/types/dashboard';

export const RECOVERY_ROUTINE: WorkoutDay = {
  name: 'Recuperación Activa',
  focus: 'Movilidad y estiramiento',
  duration_minutes: 8,
  exercises: [
    { name: 'Estiramiento de isquiotibiales', sets: 1, reps: '30s por lado', rest_seconds: 10, notes: 'Mantén la espalda recta.' },
    { name: 'Estiramiento de cuádriceps', sets: 1, reps: '30s por lado', rest_seconds: 10 },
    { name: 'Movilidad de cadera (90/90)', sets: 1, reps: '45s por lado', rest_seconds: 10 },
    { name: 'Estiramiento de pecho y hombros', sets: 1, reps: '30s por lado', rest_seconds: 10 },
    { name: 'Respiración diafragmática', sets: 1, reps: '60s', rest_seconds: 0, notes: 'Inhala 4s, exhala 6s.' },
  ],
};
```

---

## FEATURE 3: Server Actions (`src/app/dashboard/recovery-actions.ts`, nuevo archivo)

### `completeRecoveryChallenge(): Promise<{ success: boolean; alreadyDone: boolean }>`
1. `getAuthenticatedUserId()`
2. Verifica server-side que HOY es día de descanso (recalcula `isRestDay` desde la rutina activa del usuario — nunca confíes en el cliente)
3. Si no es día de descanso: devuelve error ("Este reto solo está disponible en tu día de descanso")
4. Inserta en `recovery_challenge_completions (user_id, challenge_date=hoy)` — si ya existía, `alreadyDone: true` y no repite nada
5. Si es la primera vez hoy: inserta el evento de XP en `weekly_xp_events` (`xp_type='workout'`, `xp_amount=XP_RULES.workout`, `ON CONFLICT DO NOTHING` — mismo tipo `'workout'` que un entrenamiento real, así se cierra el hueco completo)
6. `revalidatePath('/dashboard')`

### `getRecoveryStatus(): Promise<{ isRestDay: boolean; challengeCompletedToday: boolean; chestAvailableToday: boolean; chestResultToday: ChestReward | null }>`
- `chestAvailableToday` = `challengeCompletedToday && no existe fila en chest_openings para hoy`
- `chestResultToday` = si ya se abrió el cofre hoy, el resultado guardado (para no perderlo al recargar la página)

### `openDailyChest(): Promise<ChestReward>`
1. `getAuthenticatedUserId()`
2. Valida: `recovery_challenge_completions` tiene fila de hoy (si no, error — el cofre está gateado detrás del reto, NUNCA se abre sin completarlo)
3. Valida: no existe ya fila en `chest_openings` para hoy (si existe, devuelve el resultado guardado en vez de volver a tirar los dados)
4. Tira un número aleatorio y resuelve el premio con estos pesos (constantes exportadas en `recovery-actions.ts` o `league.ts`, para poder ajustarlos después sin buscar en el código):
   ```typescript
   const CHEST_WEIGHTS = { none: 0.50, xp: 0.20, streak_freeze: 0.20, frame: 0.10 };
   ```
   - `'none'` → sin premio
   - `'xp'` → entero aleatorio entre 3 y 5, insertado en `weekly_xp_events` con un `xp_type` nuevo `'chest_bonus'` (añádelo al union type `XpEventType` de la Fase 4B)
   - `'streak_freeze'` → `+1` en `streak_freeze_items` (mismo upsert de la Fase 4A)
   - `'frame'` → elige al azar un `profile_frames` que el usuario TODAVÍA no tenga en `user_unlocked_frames`; si ya los tiene todos, cae automáticamente al caso `'xp'` en su lugar
5. Inserta el resultado en `chest_openings (user_id, open_date=hoy, reward_type, reward_detail)`
6. `revalidatePath('/dashboard')`

### `setActiveFrame(frameId: string | null): Promise<void>`
Actualiza `users.active_frame_id`, validando que el marco esté en `user_unlocked_frames` del usuario (o `null` para quitarlo).

---

## FEATURE 4: UI

### Dentro de `WorkoutCard.tsx`, en el bloque `{isRestDay && (...)}` (línea ~238)
Debajo del mensaje "Descanso Total" existente, agrega una nueva sub-sección "Reto de Recuperación Activa":
- Si `!challengeCompletedToday`: card con ícono `Sparkles` o `Wind` de lucide-react, texto "Gana los +50 XP de hoy con un reto de recuperación (8 min)" + botón "Empezar estiramientos" que abre `WorkoutFocusMode` con `RECOVERY_ROUTINE`. Al completarlo (`onComplete`), llama a `completeRecoveryChallenge()`.
- Si `challengeCompletedToday && chestAvailableToday`: muestra el componente de cofre (ver abajo)
- Si ya se abrió el cofre hoy: muestra el resultado guardado (`chestResultToday`), sin poder volver a abrir

### `src/components/dashboard/RestDayChest.tsx` (nuevo, `'use client'`)
- Ícono de cofre cerrado (puedes usar `Gift` o `Package` de lucide-react, o un SVG simple) con animación Framer Motion sutil (flotando/brillando) para invitar al tap
- Al hacer tap: llama `openDailyChest()`, anima la apertura (ej. escala + rotación breve), y revela el resultado:
  - `'none'` → "Sigue participando 💪 — mañana puede tocarte algo mejor"
  - `'xp'` → "+{xpAmount} XP extra" con el mismo estilo que otros toasts de XP
  - `'streak_freeze'` → "¡Ganaste un Amuleto de Racha! 🧊" (mismo copy/estilo que en la Fase 4A)
  - `'frame'` → celebración un poco mayor (puedes usar `canvas-confetti` con pocos disparos) mostrando el nuevo marco desbloqueado con su gradiente

### Personalización de marco (sección nueva, chica, dentro de `SettingsView.tsx`)
- Lista simple de los `profile_frames` que el usuario ya desbloqueó (`user_unlocked_frames`), cada uno como un círculo de preview con su gradiente
- Tap para equipar (`setActiveFrame`), con un check visual en el que está activo
- Si no ha desbloqueado ninguno: mensaje "Completa retos de recuperación en tus días de descanso para desbloquear marcos"

### Mostrar el marco activo
Envuelve el avatar en `HeaderAvatar.tsx` con un wrapper `src/components/dashboard/AvatarFrame.tsx` (nuevo, simple: recibe `gradientClasses?: string` y pinta un anillo con `bg-gradient-to-r` detrás/alrededor del avatar vía `p-[2px] rounded-full bg-gradient-to-tr {gradientClasses}`). Si el usuario tiene `active_frame_id`, pásale el `gradientClasses` correspondiente; si no, el avatar se ve igual que ahora (sin cambios).

> **Nota para cuando se construya la Fase 4C**: el borde animado de Top 3 planeado para esa fase (`TopRankBorder`) debe reusar este mismo `AvatarFrame.tsx` en vez de crear un componente paralelo — solo le pasa un gradiente distinto según el rango. Deja esto anotado en el propio archivo `AvatarFrame.tsx` como comentario para quien implemente 4C después.

---

## Checklist de verificación
- [ ] El reto de recuperación solo aparece y solo funciona en día de descanso real (verificado server-side, no confía en el cliente)
- [ ] Completar el reto dos veces el mismo día no duplica XP (`ON CONFLICT DO NOTHING`)
- [ ] El cofre NUNCA se puede abrir sin haber completado el reto ese mismo día
- [ ] El cofre solo se puede abrir una vez por día (recargar la página no permite abrir dos veces ni volver a tirar los dados — muestra el resultado ya guardado)
- [ ] Los premios de XP del cofre están limitados a 3-5 (nunca pueden decidir un empate real en la liga por sí solos)
- [ ] Si el usuario ya tiene todos los marcos, el cofre no falla — cae a XP en su lugar
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente se rompe (WorkoutCard en día normal, Fase 4A, Fase 4B)
