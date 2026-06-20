# Prompt para Claude Code — Endurecer y profesionalizar "Training Day"

Pégale este prompt completo a Claude Code en la raíz del proyecto. Está ordenado por
prioridad. Pídele que trabaje **fase por fase**, abriendo un commit por cada bloque y
corriendo `npm run lint` + `npm run build` antes de cerrar cada fase.

---

## Contexto del proyecto

Training Day es una app de fitness y nutrición en **Next.js 16 (App Router) + React 19**,
con **NextAuth v5** (Google + credenciales), **PostgreSQL** vía el cliente crudo `pg`
(hay un `Pool` en `src/lib/db.ts`), y generación de planes con **Groq**
(`llama-3.3-70b-versatile`) en `src/app/api/{onboarding,recalculate,swap-meal,chat}/route.ts`.
El esquema vive en `db/init.sql`. No hay tests, ni middleware, ni migraciones reales.

Tu objetivo: dejar la app **robusta, segura y lista para producción**, sin romper la UX
actual ni el estilo visual. Trabaja en español latino para todo texto visible al usuario.

> Regla del repo: este Next.js puede tener APIs distintas a las que conoces. Antes de
> escribir código, lee la guía relevante en `node_modules/next/dist/docs/` y respeta los
> avisos de deprecación.

---

## FASE 1 — Seguridad (máxima prioridad)

1. **Middleware de protección de rutas.** Crea `src/middleware.ts` que valide la sesión de
   NextAuth y redirija a `/` a los no autenticados que intenten entrar a `/dashboard` y
   `/onboarding`. Bloquea también las rutas de API privadas. Define el `matcher` correcto.

2. **Rate limiting en todos los endpoints sensibles.** Aplica límites por usuario/IP en
   `/api/chat`, `/api/swap-meal`, `/api/recalculate`, `/api/onboarding` y
   `/api/auth/register`. Usa una solución simple y sin dependencias pesadas (token bucket
   en memoria con `Map`, o `@upstash/ratelimit` si hay Redis disponible — pregúntame qué
   prefiero). Devuelve `429` con mensaje claro. Esto protege la cuota de Groq y evita
   fuerza bruta.

3. **Cierra la enumeración de correos.** En `/api/auth/register`, ante un email ya
   registrado responde con un mensaje genérico de éxito o un error neutro que no revele si
   el correo existe. Aplica el mismo criterio en cualquier flujo futuro de recuperación.

4. **Cabeceras de seguridad.** En `next.config.ts` agrega `headers()` con
   Content-Security-Policy, Strict-Transport-Security, X-Frame-Options: DENY,
   X-Content-Type-Options: nosniff, Referrer-Policy y Permissions-Policy. Ajusta la CSP para
   permitir lo que la app realmente usa.

5. **Saneo y límites de entrada antes de mandar a Groq.** Crea validación (recomiendo `zod`)
   para todos los bodies de API. Limita longitud de campos de texto libre
   (`medical_restrictions`, `reason`, mensaje de chat) y recorta/escapa el contenido para
   mitigar inyección de prompt. Rechaza payloads malformados con `400`.

6. **El chat no debe confiar en el cliente.** En `/api/chat`, deja de recibir `routine`/`diet`
   desde el body. Léelos del servidor desde la BD para el usuario autenticado. Limita el
   `history` a las últimas N interacciones para acotar tokens y costo.

7. **Política de contraseñas y secretos.** Sube el mínimo de contraseña a una política
   razonable (longitud + algo de complejidad) con feedback en el formulario. Saca la
   contraseña `secret` hardcodeada de `docker-compose.yml` y muévela a variables de entorno
   con valores de ejemplo en `.env.example`.

---

## FASE 2 — Robustez y consistencia de datos

8. **Transacciones de BD.** Envuelve en una transacción (`BEGIN`/`COMMIT`/`ROLLBACK`,
   usando un client del pool) las escrituras multi-paso de `/api/onboarding` y
   `/api/recalculate` (desactivar planes previos + insertar rutina + insertar dieta). Si algo
   falla, revierte todo. Hoy un fallo a media deja estado inconsistente.

9. **Valida la matemática del LLM en el servidor.** Esta es la propuesta de valor de la app.
   Tras parsear el JSON de Groq, verifica en el servidor:
   - Que para cada día `breakfast + lunch + dinner + snack == daily_calories` (con tolerancia).
   - Que los macros sean coherentes con las calorías (±3%).
   - Que estén los 7 días y los días de descanso tengan `exercises: []`.
   Si no cumple, **reintenta el prompt una vez** y, si sigue fallando, responde con un error
   controlado y útil. Centraliza esta validación (idealmente con un esquema `zod`)
   reutilizable entre `onboarding`, `recalculate` y `swap-meal`.

10. **Manejo de fallos de IA + reintentos.** Añade reintento con backoff a las llamadas de
    Groq y mensajes de error específicos según la causa (timeout, JSON inválido, cuota).
    Nunca dejes al usuario "sin plan" sin una salida clara.

11. **Migraciones reales.** Elimina el `ensureSchema()` que corre `ALTER TABLE` en cada
    request de onboarding. O bien adopta **Drizzle** de verdad (ya está instalado: define el
    schema en TS y usa `drizzle-kit` para migraciones), o crea una carpeta `db/migrations`
    versionada con un runner. Decide una sola fuente de verdad para el esquema y documenta
    cómo aplicarlo. Pregúntame si prefiero migrar a Drizzle por completo o quedarnos con
    `pg` + migraciones SQL versionadas.

12. **Observabilidad.** Reemplaza los `console.error` sueltos por logging estructurado e
    integra una capa de errores (p. ej. Sentry) detrás de una env var, para que no
    rompa en local si no está configurada.

---

## FASE 3 — Tests y CI

13. **Suite de tests.** Configura Vitest. Cubre como mínimo:
    - La validación matemática de planes (casos válidos e inválidos).
    - El saneo/validación de inputs (zod) de cada endpoint.
    - `computeStreak()` y la lógica de fechas/semana (`getWeekStartDate`, `localYmd`).
    - Helpers de `src/lib/settings.ts`.
    Añade tests de integración para los endpoints de API con la BD mockeada o de prueba.

14. **CI.** Crea un workflow de GitHub Actions que corra `lint`, `build` y `test` en cada PR.

15. **Build de producción en Docker.** Agrega un target de producción al `Dockerfile`
    (multi-stage: `next build` + `next start` con `output: 'standalone'`), no solo `dev`.

---

## FASE 4 — UX y "más que un trabajo escolar"

16. **Recuperación de contraseña y verificación de email.** Implementa flujo de
    "olvidé mi contraseña" (token por email) y verificación de correo en el registro.
    Pregúntame qué proveedor de email usar (Resend, etc.).

17. **Página de cuenta.** Permite cambiar contraseña, **exportar mis datos** (JSON) y
    **eliminar la cuenta** (con borrado en cascada, que el esquema ya soporta). Esto también
    ayuda con privacidad/GDPR.

18. **Guardar progreso del onboarding.** Persiste el estado parcial del onboarding (por
    paso) para que el usuario no pierda todo si lo abandona o recarga.

19. **Optimización de imágenes y rendimiento.** Comprime/convierte a WebP/AVIF los logos
    (`logoTD.png` 3.8MB, `logo.png` 815KB, `letraslogo.png`, `logobg.png`), muévelos a
    `public/` y sírvelos con `next/image`. Configura `images` en `next.config.ts`. Mide y
    reporta mejoras de tamaño.

20. **Accesibilidad.** Pasa una auditoría a11y: roles/ARIA en modales y tabs, navegación por
    teclado, manejo de foco, `alt` en imágenes, contraste de color. Respeta
    `prefers-reduced-motion` para las animaciones/confetti.

21. **Consentimiento y disclaimer médico fuerte.** Como es una app de salud que da consejos
    calóricos y de entrenamiento (y recoge restricciones médicas), añade un gate de
    consentimiento explícito antes de generar planes, además del footer actual. Crea páginas
    de **Política de Privacidad** y **Términos**. Deja claro que no sustituye consejo médico
    profesional.

22. **(Opcional, alto impacto) PWA + recordatorios.** Convierte la app en PWA instalable y
    añade recordatorios/notificaciones para reforzar la racha (manifest + service worker +
    Web Push detrás de permiso del usuario).

---

## Entregables por fase

Para cada fase: un resumen corto de lo cambiado, los archivos tocados, y confirmación de
que `lint`, `build` y `test` pasan. No avances a la siguiente fase sin cerrar la anterior.
Cuando una tarea diga "pregúntame", **detente y pregunta** antes de elegir por mí.
