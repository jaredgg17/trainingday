# Training Day — Prompt Liga Social — FASE 4A (Agregar Amigos)
> Entrega este archivo a Claude Code. Esta fase ya fue implementada — se conserva como referencia. Las fases 4B (Clasificación) y 4C (Podio/Premios) están en archivos de prompt SEPARADOS — no los mezcles con este ni se los des juntos a Claude Code.

---

## CONTEXTO DEL PROYECTO

Eres un ingeniero fullstack experto trabajando en **Training Day**, PWA de fitness con:
- **Next.js 16** (App Router, Server Actions, RSC, `src/proxy.ts` como middleware)
- **PostgreSQL** vía `pg` Pool, queries raw, sin ORM. Pool y `withTransaction` en `src/lib/db.ts`
- **NextAuth v5** (Google + credenciales). Verificación de email obligatoria para credenciales (`email_verification_tokens`); Google se marca verificado automáticamente
- **Framer Motion 12**, **TailwindCSS v4**, **lucide-react**

### Paleta (dark mode siempre)
`slate-950` fondo · `slate-900` cards · `slate-800` inputs · `lime-400` acento principal · `cyan-500` acento secundario

### Reglas del codebase (OBLIGATORIAS)
1. Toda Server Action muta-datos empieza llamando a `getAuthenticatedUserId()` (patrón ya existente en `src/app/dashboard/actions.ts`)
2. Al final de cada Server Action que muta: `revalidatePath('/dashboard')`
3. Componentes client → `'use client'`; data fetching solo en RSC o Server Actions
4. No instales librerías nuevas sin avisar antes
5. Migraciones SQL: idempotentes (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`), siguiendo el estilo de `db/migrations/000X_*.sql`

### Piezas YA EXISTENTES que debes reutilizar (no reinventar)
- **`users.display_id`** (`src/lib/display-id.ts`): entero público de 6 dígitos, único, generado al crear cuenta, nunca cambia. Ya pensado como "el código para agregar amigos". Úsalo tal cual — no crees un segundo código alfanumérico.
- **Patrón de evaluación lazy** (`weekly_contracts` en `src/app/dashboard/actions.ts`, líneas ~684-810): nada de cron jobs. Se evalúa/otorga al cargar el dashboard comparando fechas con `getMondayOf()` / `getWeekStartDate()` de `src/lib/dates.ts`. Sigue este mismo patrón para cualquier lógica "semanal".
- **`computeStreak(rows, today)`** en `src/lib/dates.ts`: racha pura calculada escaneando `daily_logs`, sin contador guardado. Cualquier mecánica de "congelar racha" debe integrarse AQUÍ, no como sistema paralelo.
- **`push.ts` / `/api/push/subscribe`**: ya existe suscripción push. Reutilízalo para notificar reacciones de amigos.
- **`withTransaction`** en `src/lib/db.ts`: úsalo para la inserción atómica de amistad + recompensa al completar onboarding.
- El flujo de registro/verificación descrito por el usuario **ya está implementado**: `src/app/api/auth/register/route.ts` fuerza email de verificación; Google (`src/auth.ts`) marca `email_verified = true` automáticamente. No lo reimplementes, solo engánchate a él.
- El onboarding completo (perfil + primera rutina/dieta generada) se confirma en una única transacción dentro de `src/app/api/onboarding/route.ts` (busca `onboarding_completed = true`). Ese es el punto atómico donde se debe resolver la conexión de amigo por invitación.

---

## ⚠️ REGLAS GENERALES
- Implementa **una FEATURE a la vez** dentro de esta fase, en el orden en que aparecen abajo
- Al terminar cada feature, el código debe compilar sin errores TypeScript
- No rompas ninguna feature existente
- Todo texto de UI en español, tono directo (igual que el resto de la app)

---

# FASE 4A — Agregar Amigos + Feed de Liga + Amuleto de Emergencia

## Alcance de esta fase (y lo que NO incluye)
Esta fase cubre: base de datos social, las dos mecánicas de agregar amigos (código manual + link de invitación viral), el feed de amigos con reacciones rápidas, y el amuleto de racha como recompensa por invitar.

**NO incluye** (van en prompts separados, ya planeados): XP semanal / leaderboard con Top 3 (Fase 4B), podio animado, tarjeta de campeón y borde Top 3 (Fase 4C). El buscador por `@username` estilo Twitter/Strava queda **fuera de esta fase** — es un modelo de descubrimiento asimétrico distinto (seguir sin reciprocidad) que conviene evaluar después de validar que la gente realmente usa el código/link. Si quieres incluirlo antes de 4B, dilo explícitamente y se hace como Fase 4A-bis.

---

## FEATURE 4A-1: Esquema de base de datos

Crea `db/migrations/0010_liga_social.sql`, idempotente, siguiendo el estilo de las migraciones existentes (comentarios en español explicando cada tabla).

```sql
-- Relación de amistad. Una sola fila por par, dirección requester → addressee.
-- status: 'pending' (solicitud manual sin responder) | 'accepted'
-- Las conexiones vía link de invitación se insertan directo en 'accepted'
-- (aceptar el link ya es el consentimiento).
CREATE TABLE IF NOT EXISTS friendships (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  requester_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted'
  source        TEXT NOT NULL DEFAULT 'code',    -- 'code' | 'invite_link'
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at  TIMESTAMPTZ,
  CHECK (requester_id <> addressee_id),
  UNIQUE (requester_id, addressee_id)
);
CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships (addressee_id, status);
CREATE INDEX IF NOT EXISTS idx_friendships_requester ON friendships (requester_id, status);

-- Reacciones rápidas entre amigos ("inyección de energía").
CREATE TABLE IF NOT EXISTS friend_reactions (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  from_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji        TEXT NOT NULL,       -- '🔥' | '💪' | '⚡'
  reaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Un mismo emoji una vez por día por par (evita spam, no bloquea variar el emoji).
  UNIQUE (from_user_id, to_user_id, emoji, reaction_date)
);
CREATE INDEX IF NOT EXISTS idx_reactions_to_user ON friend_reactions (to_user_id, reaction_date DESC);

-- Inventario de amuletos de racha (freeze). Se ganan por invitar amigos ahora;
-- en Fase 4C también se otorgarán por Top 3 semanal.
CREATE TABLE IF NOT EXISTS streak_freeze_items (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quantity    INTEGER NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id)
);

-- Días en los que el usuario aplicó un amuleto (para que computeStreak los
-- cuente como activos sin necesitar entreno/agua/comida real ese día).
CREATE TABLE IF NOT EXISTS streak_freeze_applications (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  freeze_date  DATE NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, freeze_date)
);
```

Añade los tipos correspondientes en `src/types/dashboard.ts`: `Friend`, `FriendRequest`, `FriendReaction`, `LeagueEmoji = '🔥' | '💪' | '⚡'`.

---

## FEATURE 4A-2: Agregar amigos por código (`display_id`)

### Server Actions (nuevo archivo `src/app/dashboard/league-actions.ts`, mismo patrón que `actions.ts`)
- `sendFriendRequestByCode(displayId: number)`: busca `users.display_id`, valida que no sea el propio usuario, valida que no exista ya una fila `friendships` entre ambos (en cualquier dirección), inserta `status='pending', source='code'`. Devuelve error legible si el código no existe.
- `respondToFriendRequest(friendshipId: string, accept: boolean)`: valida que el usuario autenticado sea el `addressee_id`, actualiza `status` a `'accepted'` o borra la fila si se rechaza.
- `listPendingRequests()`: solicitudes entrantes (`addressee_id = yo`, `status = 'pending'`).
- `listFriends()`: amigos aceptados (unión de ambas direcciones donde `status='accepted'`), con: nombre, avatar, `display_id`, racha actual (usa `computeStreak` sobre sus `daily_logs`), y el `focus` de su rutina de hoy (para el texto "rompió Pectorales hoy").

### UI
- Nueva tab **"Liga"** en `DashboardTabs.tsx` (icono `Users` de lucide-react)
- Vista "Agregar amigo": muestra tu propio `display_id` en grande con botón copiar, e input para escribir el código de un amigo + botón "Enviar solicitud"
- Lista de solicitudes pendientes con botones Aceptar/Rechazar

---

## FEATURE 4A-3: Link de invitación viral (`/invite/[code]`)

### Landing de invitación
Crea `src/app/invite/[code]/page.tsx` (RSC público, fuera de `PROTECTED_PAGES` en `src/proxy.ts`).

- `code` = `display_id` del que invita
- Busca datos públicos del invitador (nombre, avatar, racha actual vía `computeStreak`)
- Si el `code` no corresponde a nadie → mensaje de invitación inválida, botón a la landing normal
- Si el visitante **ya tiene sesión activa** (`auth()`): muestra "¿Agregar a {nombre} como amigo?" con botón que llama una nueva Server Action `connectViaInviteCode(code)` — conexión directa `status='accepted', source='invite_link'` + recompensa (ver abajo) sin pasar por onboarding
- Si **no tiene sesión**: copy premium tipo "{Nombre} te reta a competir en su Liga esta semana. Crea tu cuenta para ver su racha y unirte." + botón "Crear cuenta y unirme" que:
  1. Llama a un route handler `POST /api/invite/set-cookie` (o Server Action) que guarda una cookie **httpOnly** `td_invite_code` (valor = `code`, `Max-Age` 30 días, `path=/`, `sameSite=lax`)
  2. Redirige a `/onboarding`

### Botón "Invitar amigo a mi Liga" (dentro de la tab Liga)
- Genera la URL `https://<dominio>/invite/<display_id del usuario>`
- Usa `navigator.share()` si está disponible (con el texto premium del copy del usuario), si no, copia al portapapeles con toast de confirmación
- Texto sugerido: `¡Ey! Te reto a competir conmigo en Training Day para ver quién mantiene la racha esta semana. Únete a mi liga: {url}`

### Conexión atómica al completar onboarding
En `src/app/api/onboarding/route.ts`, dentro del `withTransaction` existente que marca `onboarding_completed = true`:
1. Lee la cookie `td_invite_code` (vía `cookies()` de `next/headers`)
2. Si existe: resuelve el `user_id` del invitador por `display_id`, inserta en `friendships` (`status='accepted', source='invite_link'`) con `ON CONFLICT DO NOTHING`
3. Si la inserción tuvo efecto (conexión nueva): otorga recompensa (ver Feature 4A-5) a **ambos** usuarios dentro de la misma transacción
4. Borra la cookie en la respuesta

Crea `connectViaInviteCode(code: string)` como Server Action separada para el caso "ya tengo sesión" (Feature landing arriba), con la misma lógica de conexión + recompensa pero fuera de la transacción de onboarding (usa `withTransaction` igualmente para friendship + recompensa juntas).

---

## FEATURE 4A-4: Feed de amigos + reacciones rápidas

### UI (tab "Liga", sección principal)
Lista vertical minimalista, una fila por amigo:
- Avatar + nombre
- Texto dinámico: si entrenó hoy → `"{Nombre} rompió {focus} hoy 🔥"`; si no ha entrenado aún → `"{Nombre} aún no entrena hoy"`; si es día de descanso → `"{Nombre} descansa hoy"`
- A la derecha: `StreakFlame` (componente ya existente) con su racha
- 3 botones pequeños de reacción rápida: 🔥 💪 ⚡

### Server Actions
- `sendReaction(toUserId: string, emoji: LeagueEmoji)`: valida amistad `accepted` entre ambos, inserta en `friend_reactions` (silenciosamente ignora si ya existe ese emoji hoy vía `ON CONFLICT DO NOTHING`), dispara push notification al destinatario reutilizando `src/lib/push.ts` con texto `"{TuNombre} te mandó {emoji}"`
- `listReactionsReceivedToday()`: para mostrar un pequeño indicador ("3 amigos te mandaron ánimo hoy") en el propio dashboard, no solo en la tab Liga

---

## FEATURE 4A-5: Amuleto de Racha de Emergencia

### Recompensa por invitar
Al conectar dos usuarios vía `invite_link` (Feature 4A-3), dentro de la misma transacción:
```sql
INSERT INTO streak_freeze_items (user_id, quantity)
VALUES ($1, 1)
ON CONFLICT (user_id) DO UPDATE SET quantity = streak_freeze_items.quantity + 1, updated_at = NOW()
```
Aplica esto tanto al que invita como al invitado (ambos ganan 1 amuleto). Las conexiones vía código manual (`source='code'`) **no** otorgan amuleto — el amuleto es específicamente el incentivo viral del link.

### Usar el amuleto
- Server Action `useStreakFreeze()`: valida que el usuario tenga `quantity > 0`, verifica que hoy no tenga ya actividad real registrada (si ya entrenó/bebió agua/comió, no tiene sentido gastarlo — devuelve error "Ya tienes actividad hoy, no necesitas el amuleto"), inserta en `streak_freeze_applications (user_id, freeze_date=hoy)`, decrementa `quantity` en 1
- UI: en la tab Liga o junto al `StreakFlame` del dashboard, si `quantity > 0` muestra botón "🧊 Usar amuleto (te quedan N)" con confirmación ("¿Seguro? Se consumirá 1 amuleto y tu racha no se romperá hoy")

### Integración con `computeStreak`
Modifica el query que alimenta `computeStreak` en `src/app/dashboard/page.tsx` (busca `streakResult`) para incluir también los días de `streak_freeze_applications` del usuario, y ajusta `computeStreak` en `src/lib/dates.ts` para tratar esas fechas como `active` igual que un día con actividad real. Mantén la función pura (recibe las fechas de freeze como parámetro adicional, no hace queries).

---

## Checklist de verificación antes de dar por terminada la Fase 4A
- [ ] Migración `0010_liga_social.sql` aplica limpio sobre BD existente
- [ ] Agregar amigo por código funciona en ambas direcciones (solicitud → aceptar)
- [ ] Link `/invite/[code]` funciona para visitante sin sesión (cookie → onboarding → conexión) y con sesión (conexión directa)
- [ ] Ambos usuarios reciben su amuleto tras conectar por link (y NO por código manual)
- [ ] `computeStreak` respeta un día con amuleto aplicado como si hubiera actividad
- [ ] Reacciones limitadas a 1 por emoji por día por par, con push notification
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente (onboarding, dashboard, contratos semanales) se rompe
