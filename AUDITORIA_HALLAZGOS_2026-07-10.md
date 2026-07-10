# Auditoría de Seguridad y QA — Segunda pasada (Fase 1: Diagnóstico)

**Fecha:** 2026-07-10
**Alcance:** Código construido después de la auditoría original (`PROMPT_CLAUDE_CODE_AUDITORIA.md`), con foco en el sistema de Liga (amigos, XP semanal, podio, anti-trampa), reto de recuperación, escáner de código de barras y límite diario del chat.
**Estado:** Solo diagnóstico. **No se ha tocado código.** Esperando confirmación para la Fase 2 (remediación).

---

## Resumen ejecutivo

| # | Prioridad | Hallazgo | OWASP | Estado |
|---|-----------|----------|-------|--------|
| A-1 | 🔴 **Alta** | Server Actions de la Liga sin rate limiting → enumeración de `display_id` + amistad sin consentimiento + spam de push | A01 / A04 | ✅ Corregido |
| A-2 | 🟠 **Media** | Límite diario del chat evadible por carrera TOCTOU | A04 / A05 | ✅ Corregido |
| A-3 | 🟠 **Media** | `finalizeWorkout`: `SELECT`-luego-`UPDATE` no atómico sobre `consumed_at` | A04 | ✅ Corregido |
| A-4 | 🟠 **Media** | Conexión por link sin consentimiento del dueño del código enumerable | A01 / A04 | ✅ Corregido (requiere aceptación) |
| A-5 | 🟠 **Media** | `npm audit`: `postcss <8.5.10` (XSS en stringify) arrastrado por Next 16.2.7 | A06 | ✅ Corregido (override) |
| A-6 | 🟡 **Baja** | Server Actions de escritura (`createFoodProduct`, `addFoodLog`, …) sin límite → flood del catálogo compartido | A04 | ✅ Corregido |
| A-7 | 🟡 **Baja** | `/api/account/export` sin rate limit, consulta pesada multi-tabla | A04 | ✅ Corregido |
| A-8 | 🟡 **Baja** | Avatar acepta cualquier `data:image/*` (incl. `svg+xml`) hasta 2.7 MB; solo se valida el prefijo | A03 (leve) | ✅ Corregido |

> **Nota importante para calibrar expectativas:** el hotspot que el brief marcó como "XP de Liga otorgado dos veces" (carrera en `finalizeWorkout` / `chat_usage_daily`) **no produce doble XP**, porque `weekly_xp_events` tiene `UNIQUE (user_id, event_date, xp_type)` y `awardXpForToday` hace `ON CONFLICT DO NOTHING`. La carrera existe, pero el daño real es de **cuota/consistencia**, no de puntos duplicados. Ver A-2 y A-3.

---

## 🔴 ALTA

### A-1 — Las Server Actions de la Liga no tienen rate limiting: `display_id` de 6 dígitos enumerable, amistad forzada y spam

**Archivos:**
- `src/app/dashboard/league-actions.ts:44` — `sendFriendRequestByCode`
- `src/app/dashboard/league-actions.ts:176` — `connectViaInviteCode`
- `src/app/dashboard/league-actions.ts:223` — `sendReaction`
- (raíz del problema) `src/lib/rate-limit.ts` — `enforceRateLimit` se invoca **solo** en route handlers de `/api/*`, nunca en Server Actions.

**OWASP:** A01 (Broken Access Control) · A04 (Insecure Design) · Enumeración.

**Descripción:** El código público es un entero de 6 dígitos (`display-id.ts`: 100000–999999 → 900k combinaciones). Un atacante autenticado puede scriptear llamadas directas (`fetch` al endpoint de Server Action) sin ningún límite porque el token bucket solo está cableado en las rutas de API. Consecuencias concretas:

1. **Enumeración:** `sendFriendRequestByCode` devuelve mensajes distintos para código inexistente (`"No existe ningún atleta con ese código."`, línea 56) vs. existente (`"Ya son amigos."` / `"Ya le enviaste una solicitud."`, líneas 72–79). Eso permite mapear los 900k códigos y descubrir qué cuentas existen.
2. **Amistad sin consentimiento:** ver A-4 y el detalle en `connectViaInviteCode`.
3. **Spam de notificaciones push:** `sendReaction` (línea 265) dispara `sendPushToUser` a la víctima. El `UNIQUE` limita a 3 emojis/día por par, pero sin rate limit el atacante puede recorrer a todos sus "amigos" forzados y saturar de push.

**Propuesta de fix (1–2 líneas):** Extraer un helper `enforceActionRateLimit(userId, bucket, cfg)` reutilizando el token bucket existente (leyendo IP con `headers()` de `next/headers`), y llamarlo al inicio de cada Server Action sensible de Liga. Unificar los mensajes de error de `sendFriendRequestByCode` para que no distingan existencia.

---

## 🟠 MEDIA

### A-2 — Límite diario del chat (`CHAT_DAILY_LIMIT = 2`) evadible por carrera TOCTOU

**Archivos:**
- `src/app/api/chat/route.ts:54-69` — lectura del contador y verificación del límite (gate).
- `src/app/api/chat/route.ts:124-131` — incremento atómico (después de llamar a Groq).

**OWASP:** A04 (Insecure Design) · A05.

**Descripción:** El gate (`SELECT message_count … ; if (usedToday >= CHAT_DAILY_LIMIT) 403`) está separado del incremento. Con `message_count = 0/1`, N requests concurrentes leen el mismo valor bajo, todas pasan el gate, todas llaman a Groq y luego todas incrementan. El rate limit por minuto (`chat: 15`) acota el estallido, pero un burst concurrente permite ~15 llamadas a Groq en un día en lugar de 2 (bypass ~7.5× sobre el endpoint más caro). No hay doble XP aquí, es puro consumo de cuota.

**Propuesta de fix:** Reservar el cupo **antes** de llamar a Groq, de forma atómica y condicional:
```sql
INSERT INTO chat_usage_daily (user_id, usage_date, message_count) VALUES ($1, CURRENT_DATE, 1)
ON CONFLICT (user_id, usage_date) DO UPDATE SET message_count = chat_usage_daily.message_count + 1
WHERE chat_usage_daily.message_count < $2  -- CHAT_DAILY_LIMIT
RETURNING message_count;
```
Si no devuelve fila → `403`. Si Groq falla luego, hacer un `UPDATE … message_count - 1` best-effort para devolver el cupo (mantiene la política actual de "no cobrar en fallo").

---

### A-3 — `finalizeWorkout`: patrón `SELECT`-luego-`UPDATE` no atómico sobre `consumed_at`

**Archivo:** `src/app/dashboard/actions.ts:137-150`.

**OWASP:** A04 (Insecure Design).

**Descripción:** Se hace `SELECT started_at, expected_minutes, consumed_at` (línea 137) y, tras el chequeo, un `UPDATE … SET consumed_at = NOW()` separado (línea 150). Dos requests con el mismo `focusSessionId` (doble clic / reintento) pueden leer `consumed_at = NULL` a la vez. **El doble XP NO ocurre** gracias al `UNIQUE (user_id, event_date, xp_type)` de `weekly_xp_events` (`db/migrations/0011_liga_xp.sql:21`) + `ON CONFLICT DO NOTHING` en `awardXpForToday`. Queda como problema de consistencia/robustez (defensa en profundidad, y evita que la semántica de `too_short`/replay dependa del timing).

**Propuesta de fix:** Consumir la sesión de forma atómica y usar el `RETURNING` para el resto:
```sql
UPDATE workout_focus_sessions SET consumed_at = NOW()
WHERE id = $1 AND user_id = $2 AND consumed_at IS NULL
RETURNING started_at, expected_minutes;
```
Si `rowCount === 0` → tratar como sesión inexistente/ya usada (`reason: 'no_focus_mode'`). Elimina el `SELECT` previo.

---

### A-4 — `connectViaInviteCode` conecta la amistad SIN consentimiento del destinatario

**Archivos:** `src/app/dashboard/league-actions.ts:176-213` · `src/lib/league.ts:326-362` (`connectFriendship`).

**OWASP:** A01 · A04 (Insecure Design).

**Descripción:** La acción recibe `code` directamente del cliente e inserta una amistad **ya `accepted`** (inviter → yo) y otorga 1 amuleto a cada parte, sin ninguna aprobación del dueño del código. Combinado con A-1 (códigos enumerables), un atacante autenticado puede auto-agregarse como amigo de usuarios arbitrarios, ver su feed de Liga (nombre, avatar, racha, foco de hoy, si entrenó) y mandarles push. Además cada nueva víctima distinta = +1 amuleto para el atacante (farmeo acotado por nº de usuarios reales).

**Propuesta de fix (implica decisión de producto — preguntar antes):** Como mínimo, cubrir con el rate limiting de A-1. Idealmente, para el flujo de link exigir que el código venga de la cookie `httpOnly` que ya deja `/invite` (patrón que sí usa `onboarding`), en vez de un `code` arbitrario del cliente; o pedir aceptación del destinatario para conexiones originadas por código.

---

### A-5 — `npm audit`: `postcss <8.5.10` (XSS en CSS stringify) vía Next 16.2.7

**Evidencia:** `npm audit --omit=dev` → 2 moderate. `postcss <8.5.10` (GHSA-qx2v-qp2m-jg93), dependencia transitiva de `next 16.2.7`.

**OWASP:** A06 (Vulnerable and Outdated Components).

**Descripción:** Es dependencia de **build** (PostCSS procesa CSS en compilación), no expuesta en runtime a input de usuario, así que la explotabilidad real es baja. `npm audit fix --force` intentaría degradar Next a 9.x (**no hacer**). `html5-qrcode ^2.3.8` no tiene advisories en `npm audit`.

**Propuesta de fix:** Actualizar Next a la versión que traiga `postcss ≥ 8.5.10` cuando esté disponible; mientras, documentar el riesgo aceptado. No forzar el downgrade.

---

## 🟡 BAJA

### A-6 — Server Actions de escritura sin límite → flood del catálogo compartido `food_products`

**Archivos:** `src/app/dashboard/actions.ts:497` (`createFoodProduct`), `:550` (`addFoodLog`), `:680` (`logExerciseWeight`).
**Fix:** Cubrir con el helper de rate limiting de A-1. `createFoodProduct` escribe en la tabla **compartida** `food_products` (aunque `ON CONFLICT (barcode) DO NOTHING` evita sobrescribir), y `addFoodLog` no tiene tope por día.

### A-7 — `/api/account/export` sin rate limit y con consulta pesada

**Archivo:** `src/app/api/account/export/route.ts`.
**Fix:** Añadir preset (p. ej. `{ limit: 5, windowMs: 60_000, userId }`). Consulta 6 tablas con `SELECT *`; repetición abusiva es costosa.

### A-8 — Avatar acepta cualquier `data:image/*` (incluido `svg+xml`) hasta 2.7 MB

**Archivo:** `src/app/dashboard/actions.ts:401-405`.
**Descripción:** Solo se valida `startsWith('data:image/')` y el tamaño. **No es XSS** (se pinta en `<img src>` plano en `HeaderAvatar.tsx:35`, que no ejecuta SVG), pero conviene restringir a `png|jpeg|webp` y verificar que el base64 decodifique, para no almacenar payloads arbitrarios etiquetados como imagen.
**Fix:** Whitelist de mime raster + validación básica del base64.

---

## ✅ Verificado y correcto (hotspots del brief que resultaron bien resueltos)

- **Cookie de invitación `td_invite_code`:** `httpOnly`, `sameSite: 'lax'`, `secure` en prod, `path:'/'` (`src/app/api/invite/set-cookie/route.ts:23-29`). El servidor resuelve el `inviterId` por su cuenta desde `display_id` dentro de la transacción del onboarding — **nunca** confía en un `user_id` del cliente (`src/app/api/onboarding/route.ts:284-412`).
- **`Permissions-Policy`:** `camera=(self)` (no más laxo) + `microphone=()`, `geolocation=()` (`next.config.ts:31-33`).
- **Escáner / código de barras:** `barcodeSchema` = `^\d{8,14}$` (`src/lib/validation.ts:175-178`) → sin inyección de path/SSRF en la URL de Open Food Facts; el fetch a OFF es server-side con timeout de 8 s y User-Agent (`src/app/api/food/lookup/route.ts`).
- **Reacciones / cofre / amuleto:** restricciones de unicidad por día correctas — `friend_reactions UNIQUE(from,to,emoji,reaction_date)`, `chest_openings UNIQUE(user_id,open_date)`, `streak_freeze_applications UNIQUE(user_id,freeze_date)`; `useStreakFreeze` usa `SELECT … FOR UPDATE` + transacción (`league-actions.ts:298-339`); `openDailyChest` resuelve todo el premio dentro de una transacción con claim idempotente (`recovery-actions.ts:83-172`). Les falta rate limiting (A-1) pero el estado no se puede duplicar.
- **Idempotencia de XP:** `weekly_xp_events UNIQUE(user_id,event_date,xp_type)` protege los 4 tipos de XP frente a recargas/reintentos.
- **Límite de avatar / body:** `AVATAR_MAX_CHARS = 2_700_000` + `serverActions.bodySizeLimit: '3mb'` (`actions.ts:392`, `next.config.ts:42-46`) → el vector de DoS por payload gigante **está** acotado (ver A-8 solo por el tipo MIME).
- **Enumeración de email en registro:** respuesta genérica idéntica exista o no la cuenta (`src/app/api/auth/register/route.ts:56-59`).
- **Manejo de errores:** los handlers devuelven mensajes genéricos y registran con `logError`; no se observó fuga de stack traces ni de errores internos de Postgres al cliente.
- **Aislamiento por usuario:** todas las Server Actions revisadas empiezan por `getAuthenticatedUserId()` y filtran por `user_id` en cada query (incl. `AND user_id = $x` en updates de dietas/rutinas).

---

## Fase 2 — Remediación (aplicada el 2026-07-10)

Verificación global tras todos los cambios: **`npm run lint` (0 errores)**, **`npm run build` OK**, **`npm test` 129/129**.

### A-1 — Rate limiting en Server Actions
- `src/lib/rate-limit.ts`: nuevo helper `actionRateLimit(bucket, userId, cfg)` (reusa el token bucket, keyed por usuario) + presets `ACTION_RATE_LIMITS`.
- Aplicado en `src/app/dashboard/league-actions.ts`: `sendFriendRequestByCode` (10/min), `connectViaInviteCode` (10/min), `sendReaction` (30/min).

### A-2 — Cupo diario del chat atómico (cierra el TOCTOU)
- `src/app/api/chat/route.ts`: se elimina el `SELECT`-gate + incremento posterior; ahora se **reserva** el cupo antes de Groq con un `INSERT … ON CONFLICT DO UPDATE SET message_count = +1 WHERE message_count < límite RETURNING`. Si no devuelve fila → `403`. En fallo de Groq se hace `UPDATE … -1` (refund, mantiene "no cobrar en fallo").
- `tests/api-chat.test.ts`: actualizado a la conducta vigente + nuevo caso "403 sin cupo, no llama a Groq".

### A-3 — Consumo atómico de la sesión de Enfoque
- `src/app/dashboard/actions.ts` (`finalizeWorkout`): el `SELECT consumed_at` + `UPDATE` separado se reemplaza por `UPDATE … WHERE consumed_at IS NULL RETURNING started_at, expected_minutes`. Solo una request gana la fila.

### A-4 — Conexión por link requiere aceptación (decisión de producto elegida)
- `src/lib/league.ts`: nuevo `acceptFriendship(client, id, addresseeId)` — acepta la solicitud y, si su `source = 'invite_link'`, paga 1 amuleto a ambos **al aceptar**.
- `src/app/dashboard/league-actions.ts`: `connectViaInviteCode` ya no auto-acepta — crea una solicitud `pending` (salvo que el dueño ya te hubiera enviado una, que sí se acepta al instante como consentimiento); `respondToFriendRequest` acepta en transacción y dispara la recompensa.
- `src/components/invite/InviteActions.tsx`: UI a "Enviar solicitud" / "¡Solicitud enviada!".
- El flujo de onboarding por link (cookie `httpOnly` + alta completa) se mantiene con conexión directa: es consentido por ambas partes y no es el vector enumerable.

### A-5 — postcss parcheado sin tocar Next
- `package.json`: `overrides: { "postcss": "^8.5.16" }` → todo el árbol usa 8.5.16. **`npm audit --omit=dev` = 0 vulnerabilidades.**

### A-6 — Rate limiting en Server Actions de escritura
- `src/app/dashboard/actions.ts`: `createFoodProduct` (20/min), `addFoodLog` (40/min), `updateUserAvatar` (10/min).

### A-7 — Rate limit del export de datos
- `src/app/api/account/export/route.ts`: `GET(req)` + `enforceRateLimit('account-export', 5/min por usuario)`.

### A-8 — Whitelist de MIME del avatar
- `src/app/dashboard/actions.ts`: regex `^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}$` (excluye `svg+xml` y payloads arbitrarios; exige base64 estructural). El tope de tamaño se evalúa antes del regex.

---

## Riesgo aceptado / pendiente de decisión

- **`npm audit` (árbol completo): 4 moderate en `esbuild`** vía `drizzle-kit` (`@esbuild-kit/*`) y `vitest`/`vite` — **solo dev**: advisories del *dev server* de esbuild (GHSA-67mh-4wv8-2f99, GHSA-g7r4-m6w7-qqqr), sin exposición en runtime de producción (`--omit=dev` = 0). El `fix --force` degradaría el tooling de migraciones. **Recomendación:** subir `drizzle-kit` a una versión con esbuild parcheado cuando toque mantenimiento; no bloquea producción.
- **A-3 nota:** la carrera nunca producía doble XP (idempotencia por `UNIQUE(user_id,event_date,xp_type)`); el fix es de robustez/consistencia.
