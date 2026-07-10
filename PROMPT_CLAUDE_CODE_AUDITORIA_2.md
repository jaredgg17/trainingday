# Training Day — Auditoría de Seguridad y QA (segunda pasada)
> Pégale este prompt completo a Claude Code, en la raíz del proyecto, en VS Code (no en un chat sin acceso real al repo — necesitas correr `lint`/`build` en bucle durante la Fase 2).

Actúa como Auditor de Seguridad Senior y Especialista en QA para esta app Full-Stack en Next.js 16 + TypeScript + PostgreSQL. Revisión exhaustiva y defensiva enfocada en robustez, consistencia de datos y mitigación de riesgos OWASP.

---

## Antes de empezar: lee `PROMPT_CLAUDE_CODE_AUDITORIA.md`

Ya existe una auditoría anterior en este mismo repo. La mayoría de sus 22 puntos (middleware de rutas — hoy es `src/proxy.ts`, rate limiting en `src/lib/rate-limit.ts`, cabeceras de seguridad en `next.config.ts`, transacciones con `withTransaction`, validación matemática en `src/lib/plan-validation.ts`, verificación de email, recuperación de contraseña, tests con Vitest) **ya están implementados**. No los re-audites desde cero asumiendo que faltan — verifica que sigan bien aplicados y busca huecos NUEVOS, sobre todo en todo lo construido después de esa auditoría (sistema de Liga: amigos, XP semanal, podio, anti-trampa, reto de recuperación, escáner de código de barras, límite diario del chat).

---

## FASE 1: ANÁLISIS Y DIAGNÓSTICO

Examina el repo completo con esta guía:

1. **Server Actions y endpoints de API**: fugas de información, datos confiados ciegamente al cliente, cobertura real de validaciones Zod (límites de longitud, tipos, entradas inesperadas), manejo de errores que no exponga stack traces ni errores internos de Postgres al cliente.
2. **Base de datos y transacciones**: condiciones de carrera, inconsistencias lógicas en cálculos de calorías/macros, mutaciones que necesiten bloques atómicos adicionales.
3. **NextAuth, CSP (`next.config.ts`) y `src/proxy.ts`**: omisiones lógicas en estados de carga asíncronos o validación de sesiones.
4. **OWASP A06 — Componentes vulnerables**: corre `npm audit`, revisa si `html5-qrcode` u otras dependencias instaladas durante el desarrollo reciente tienen CVEs conocidos, y si hay paquetes sin actualizar con vulnerabilidades reportadas.

### Puntos calientes conocidos (código nuevo, poco probado, revisa estos primero)

- **Reuso/carrera en `workout_focus_sessions`** (`src/app/dashboard/actions.ts`, `finalizeWorkout`): el flujo actual hace un `SELECT` de `consumed_at` y luego un `UPDATE` separado. Si dos requests casi simultáneas llegan con el mismo `focusSessionId` (doble clic, reintento de red), ambas podrían leer `consumed_at = NULL` antes de que cualquiera actualice, otorgando XP de Liga dos veces. Verifica si hace falta un `UPDATE ... WHERE consumed_at IS NULL RETURNING *` atómico en vez del patrón SELECT-luego-UPDATE.
- **Mismo patrón de carrera en `chat_usage_daily`** (`/api/chat/route.ts`): confirma que el incremento del contador diario sea atómico y no permita, con dos requests concurrentes, pasarse del límite de 2 mensajes/día.
- **`sendFriendRequestByCode`** (`src/app/dashboard/league-actions.ts` o donde viva): un código de `display_id` es de solo 6 dígitos (900,000 combinaciones) — verifica que tenga rate limiting específico, no solo el general. Sin límite, se puede enumerar códigos válidos o spamear solicitudes de amistad a usuarios al azar.
- **Subida de avatar en base64** (`updateUserAvatar` en `actions.ts`, columna `users.avatar_url TEXT`): confirma que exista un límite de tamaño de archivo/payload antes de guardarlo. Sin límite es un vector de DoS (payloads gigantes inflando la BD y el tiempo de respuesta).
- **Cookie de invitación `td_invite_code`** (Fase 4A de Liga): confirma que sea `httpOnly`, con `sameSite` apropiado, y que el servidor SIEMPRE resuelva el `user_id` del invitador por su cuenta (nunca confíe en un `user_id` que venga directo del cliente) al conectar la amistad.
- **Reacciones de amigos, apertura de cofre, uso de amuleto**: confirma que las Server Actions de la Liga construidas en las últimas fases tengan rate limiting o al menos las mismas restricciones de unicidad por día que ya se diseñaron (no deberían depender solo de la lógica de UI para no poder llamarse repetidamente vía fetch directo).
- **Permissions-Policy de cámara** (`next.config.ts`, cambiado para el escáner de código de barras): confirma que solo permita `camera=(self)` y no una política más laxa por error.

Genera el reporte de la Fase 1 como un **archivo markdown nuevo** en la raíz del repo (`AUDITORIA_HALLAZGOS_[fecha-de-hoy].md`), con cada hallazgo:
- Clasificado en **Alta / Media / Baja** prioridad
- Con **archivo y línea exacta** (no descripciones genéricas tipo "revisar la autenticación")
- Con la categoría OWASP correspondiente cuando aplique
- Con una propuesta concreta de fix (1-2 líneas)

Detén tu ejecución ahí y espera mi confirmación antes de tocar código.

---

## FASE 2: REMEDIACIÓN

Cuando yo confirme la lista, corrige cada punto **de forma aislada** (un hallazgo o grupo relacionado a la vez):
- TypeScript estricto, sin romper compatibilidad con Turbopack
- Corre `npm run lint` y `npm run build` después de cada corrección antes de seguir con la siguiente
- No mezcles fixes de prioridad Alta con refactors cosméticos en el mismo paso
- Si un fix implica una decisión de producto (ej. cambiar un límite, tumbar una feature, cambiar UX), pregúntame antes de decidir por tu cuenta

Empieza con el escaneo de la Fase 1.
