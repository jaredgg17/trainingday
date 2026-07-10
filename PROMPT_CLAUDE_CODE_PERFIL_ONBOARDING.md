# Training Day — Prompt: Perfil de Usuario + Onboarding Expandido

> Entrega este archivo a Claude Code. Trabaja **fase por fase** y espera confirmación antes de continuar.
> Corre `npm run lint` y `tsc --noEmit` al cerrar cada fase.

---

## CONTEXTO DEL PROYECTO

Eres un ingeniero fullstack experto en **Training Day**, una PWA de fitness personalizada.
Stack: Next.js 16 App Router, PostgreSQL raw (`pg` Pool en `src/lib/db.ts`), NextAuth v5,
TailwindCSS v4, Framer Motion 12, Groq SDK (`llama-3.3-70b-versatile`), lucide-react.

Lee `node_modules/next/dist/docs/` antes de escribir cualquier código Next.js.

**Paleta de colores (dark mode siempre):**
- Fondo: `slate-950` · Cards: `slate-900` · Inputs: `slate-800`
- Acento principal: `lime-400` · Acento secundario: `cyan-500`
- Texto: `slate-50` · Texto apagado: `slate-500`

**Reglas del codebase:**
1. Server Actions en `actions.ts` siempre llaman `getAuthenticatedUserId()` primero.
2. Al final de cada SA que muta datos: `revalidatePath('/dashboard')`.
3. Componentes client: `'use client'`; data fetching solo en RSC o Server Actions.
4. No instalar librerías que no estén en `package.json` sin avisarlo primero.

---

---

# FASE 1 — Identidad de usuario & Perfil

---

## 1A. MIGRACIÓN DE BASE DE DATOS

Crea el archivo `db/migrations/0008_user_profile.sql` con este DDL (idempotente):

```sql
-- Nombre real del usuario
ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name  TEXT;

-- ID único visible para compartir con amigos (futuro sistema de amigos)
-- 6 dígitos, generado al crear cuenta, nunca cambia
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_id INT UNIQUE;

-- Foto de perfil
-- TODO: migrar a Cloudinary/S3/Supabase Storage antes de producción.
-- Por ahora se almacena como data URL base64 (jpg/png convertido).
-- La foto subida por el usuario tiene prioridad sobre la foto de Google.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- Rellenar display_id para usuarios existentes que no lo tienen
UPDATE users
SET display_id = floor(random() * 900000 + 100000)::INT
WHERE display_id IS NULL;
```

Ejecuta la migración con `npm run db:migrate`.
Documenta en el README que esta es la migración 0008.

---

## 1B. GENERACIÓN DE display_id EN REGISTRO

En `/api/auth/register` y en el callback de NextAuth para Google (proveedor), al crear un nuevo usuario en la tabla `users`:
- Generar un número aleatorio de 6 dígitos: `FLOOR(RANDOM() * 900000 + 100000)`.
- Reintentar una vez si hay colisión (`ON CONFLICT` en la inserción o check previo).
- Nunca cambiar el `display_id` después de crearse.

---

## 1C. TIPOS TYPESCRIPT

En `src/types/index.ts`, añade o actualiza el tipo de usuario:

```typescript
interface UserProfile {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayId: number;            // ej. 483921 → se muestra como #483921
  avatarUrl: string | null;     // data URL base64 o URL de Google
  googleImage: string | null;   // foto original de Google (de la sesión NextAuth)
  // ...resto de campos existentes
}
```

---

## 1D. SERVER ACTIONS EN `dashboard/actions.ts`

### `updateUserProfile`
```typescript
export async function updateUserProfile(input: {
  firstName: string;
  lastName: string;
}): Promise<{ success: boolean; error?: string }>
```
- Valida que ambos campos no estén vacíos y tengan menos de 50 caracteres cada uno.
- `UPDATE users SET first_name = $1, last_name = $2 WHERE id = $3`
- `revalidatePath('/dashboard')`

### `updateUserAvatar`
```typescript
export async function updateUserAvatar(
  avatarDataUrl: string   // base64 data URL: "data:image/webp;base64,..."
): Promise<{ success: boolean; error?: string }>
```
- Valida que el string empiece con `data:image/` y tenga menos de 2 MB (base64 ≈ 2.7 × bytes → límite de 2.7 MB de string).
- `UPDATE users SET avatar_url = $1 WHERE id = $2`
- `revalidatePath('/dashboard')`

---

## 1E. AVATAR EN EL HEADER DEL DASHBOARD

En `DashboardTabs.tsx` (o en el header del RSC `dashboard/page.tsx`), en la esquina superior derecha:

```
[Avatar 40px] ← foto de perfil subida, o foto de Google, o iniciales
```

**Lógica de avatar (prioridad):**
1. Si `avatarUrl` existe en BD → usarlo.
2. Si no, si `session.user.image` de NextAuth (Google) existe → usarlo.
3. Si no → mostrar círculo `bg-slate-800` con las iniciales del nombre (`firstName[0] + lastName[0]`), texto `lime-400`, `font-black`.

**Comportamiento:**
- El avatar es un botón.
- Al hacer click → activa el tab de `'settings'` en `DashboardTabs` (o navega a `/settings` si es una ruta separada).
- Añadir un pequeño tooltip `"Ajustes"` al hacer hover.

**Estilo del avatar:**
- `w-10 h-10 rounded-full object-cover ring-2 ring-slate-800 hover:ring-lime-400 transition-all cursor-pointer`

---

## 1F. PÁGINA / TAB DE AJUSTES

Si no existe una pestaña o página de ajustes, créala. Puede ser un tab nuevo en `DashboardTabs` con valor `'settings'`, o una ruta `/settings` — elige la que sea más consistente con la arquitectura actual.

La página de ajustes debe contener dos secciones:

### Sección 1 — Identidad
```
Foto de perfil
[ Avatar actual 80px ]  [Cambiar foto]

Nombre
[ Nombre ]  [ Apellido ]

Tu ID de Training Day
#483921  [Copiar]

[Guardar cambios]
```

**Input de foto:**
- `<input type="file" accept="image/jpeg,image/png,image/webp" />` oculto, activado por botón.
- Al seleccionar un archivo:
  1. Validar tamaño ≤ 2 MB. Si supera → mostrar error `"La imagen debe pesar menos de 2 MB"`.
  2. Convertir a base64 con `FileReader.readAsDataURL()`.
  3. Mostrar preview inmediato en la UI antes de guardar.
  4. Llamar `updateUserAvatar(dataUrl)` al confirmar.

**Copiar ID:**
- `navigator.clipboard.writeText('#' + displayId)`
- Mostrar feedback: el texto del botón cambia a `"¡Copiado!"` por 2 segundos.

### Sección 2 — Cuenta
- Email actual (solo lectura).
- Botón `"Cerrar sesión"` que llama a `signOut()` de NextAuth.

---

## 1G. REEMPLAZAR EMAIL POR NOMBRE EN LA UI

En todos los lugares donde el dashboard muestre el email del usuario:
- Reemplazar por `firstName + ' ' + lastName` si están disponibles.
- Si aún no tiene nombre configurado (usuarios existentes) → mostrar `"Tu perfil"` como placeholder y un nudge sutil: `"Añade tu nombre en Ajustes ↗"`.

---

---

# FASE 2 — Formulario de Onboarding Expandido

> Implementar después de confirmar Fase 1.

---

## 2A. MIGRACIÓN DE BASE DE DATOS

Añade al mismo archivo de migración o crea `db/migrations/0009_onboarding_extended.sql`:

```sql
-- Todos los campos son NULLABLE para no romper usuarios existentes
ALTER TABLE users ADD COLUMN IF NOT EXISTS sleep_hours          INT;           -- 4-10
ALTER TABLE users ADD COLUMN IF NOT EXISTS stress_level         INT;           -- 1-5
ALTER TABLE users ADD COLUMN IF NOT EXISTS job_type             TEXT;          -- 'sedentary' | 'light' | 'active'
ALTER TABLE users ADD COLUMN IF NOT EXISTS meals_per_day_habit  INT;           -- 2-6
ALTER TABLE users ADD COLUMN IF NOT EXISTS diet_type            TEXT;          -- 'omnivore' | 'vegetarian' | 'vegan' | 'gluten_free' | 'lactose_free'
ALTER TABLE users ADD COLUMN IF NOT EXISTS food_restrictions    TEXT;          -- texto libre, ej. "no mariscos, alérgico a nueces"
ALTER TABLE users ADD COLUMN IF NOT EXISTS supplements          TEXT[];        -- ['protein', 'creatine', 'none', ...]
ALTER TABLE users ADD COLUMN IF NOT EXISTS equipment            TEXT;          -- 'full_gym' | 'dumbbells' | 'bodyweight'
ALTER TABLE users ADD COLUMN IF NOT EXISTS physical_limitations TEXT;          -- texto libre, ej. "rodilla derecha, lumbar"
ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_weight_goal_kg DECIMAL(3,2); -- 0.25 | 0.50 | 0.75 | 1.00 — solo si objetivo es perder grasa
```

---

## 2B. WIZARD DE ONBOARDING — ESTRUCTURA GENERAL

El formulario de onboarding pasa a ser un **wizard multi-paso**. Refactoriza el formulario actual en `src/app/onboarding/` para seguir esta estructura.

### Pasos del wizard

| Paso | Título | Contenido |
|------|--------|-----------|
| 1 | Tu perfil | Nombre, apellido, edad, sexo, peso actual, talla, objetivo principal |
| 2 | Tu estilo de vida | Tipo de trabajo, horas de sueño, nivel de estrés, comidas al día actualmente |
| 3 | Tu alimentación | Tipo de dieta, restricciones / alergias, suplementos actuales |
| 4 | Tu entrenamiento | Equipamiento disponible, experiencia, lesiones o limitaciones físicas |
| 5 | Tu meta* | Solo si objetivo = perder grasa: meta semanal de pérdida + cálculo de tiempo estimado |

*El paso 5 se salta automáticamente si el objetivo es ganar músculo o mantenimiento.

---

## 2C. ANIMACIONES ENTRE PASOS

Usa Framer Motion (ya instalado). Cada paso debe animar entrada y salida:

```typescript
// Variantes para el wizard
const stepVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 60 : -60,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
    transition: { duration: 0.3, ease: 'easeOut' },
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -60 : 60,
    opacity: 0,
    transition: { duration: 0.2, ease: 'easeIn' },
  }),
};
```

- `direction`: 1 = avanzar (desliza de derecha a izquierda), -1 = retroceder.
- Usa `AnimatePresence mode="wait"` con `custom={direction}` en el contenedor.
- El paso actual se renderiza con `key={step}` para que AnimatePresence detecte el cambio.

**Barra de progreso animada** en la parte superior:
```
●──────────────────────○  Paso 1 de 4
████████░░░░░░░░░░░░░░  25%
```
- Barra: `bg-slate-800` de base, `bg-lime-400` para el progreso.
- Animar el ancho con `motion.div` y `animate={{ width: \`${progress}%\` }}`.

---

## 2D. PASO 1 — Tu perfil

Campos (los que ya existan en el formulario actual, moverlos aquí):
- `firstName` — input texto, requerido
- `lastName` — input texto, requerido
- `age` — input número (15-80)
- `sex` — selector: Masculino / Femenino
- `currentWeightKg` — input número con decimal
- `heightCm` — input número
- `goal` — selector de tarjetas:
  - 💪 Ganar músculo
  - 🔥 Perder grasa
  - ⚖️ Mantenimiento

---

## 2E. PASO 2 — Tu estilo de vida

- `jobType` — selector de tarjetas con ícono:
  - 🖥 Trabajo sedentario (escritorio / remoto)
  - 🚶 Trabajo moderado (de pie, camino)
  - 🏗 Trabajo activo (físico, carga)
- `sleepHours` — slider de 4 a 10 horas, valor visible en tiempo real
- `stressLevel` — 5 botones del 1 al 5 con etiquetas: `Muy bajo / Bajo / Moderado / Alto / Muy alto`
- `mealsPerDayHabit` — selector numérico: 2 / 3 / 4 / 5 / 6 comidas

---

## 2F. PASO 3 — Tu alimentación

- `dietType` — selector de chips (uno a la vez):
  - Omnívora / Vegetariana / Vegana / Sin gluten / Sin lactosa
- `foodRestrictions` — textarea, placeholder: `"Ej: no marisco, alérgico a nueces, no cebolla"` — opcional, máx 200 caracteres
- `supplements` — checkboxes (múltiple selección):
  - Proteína en polvo / Creatina / Multivitamínico / Omega-3 / Ninguno

---

## 2G. PASO 4 — Tu entrenamiento

- `equipment` — selector de tarjetas:
  - 🏋️ Gimnasio completo
  - 🏠 Mancuernas en casa
  - 🤸 Solo peso corporal
- `experienceLevel` — selector de tarjetas (reemplaza el campo actual si existe):
  - 🌱 Principiante (< 1 año)
  - 📈 Intermedio (1-3 años)
  - 🔥 Avanzado (> 3 años)
- `physicalLimitations` — textarea, placeholder: `"Ej: molestia en rodilla derecha, lumbar sensible"` — opcional, máx 200 caracteres

---

## 2H. PASO 5 — Tu meta (condicional, solo si goal === 'lose_fat')

- `targetWeightKg` — peso objetivo en kg (ya debe existir o agregar)
- `weeklyWeightGoalKg` — selector de 4 opciones en tarjetas:

```
[0.25 kg/sem]  [0.50 kg/sem]  [0.75 kg/sem]  [1.00 kg/sem]
 Ritmo suave   Recomendado    Agresivo         Máximo
```

- Debajo del selector, mostrar el cálculo en tiempo real:
```
Con tu meta de perder X kg a 0.5 kg/semana:
⏱ Tiempo estimado: ~12 semanas (3 meses)
```
  - Fórmula: `Math.ceil((currentWeight - targetWeight) / weeklyGoal)` semanas.
  - Si el usuario selecciona 1 kg/semana, mostrar advertencia:
    `⚠️ Perder más de 0.75 kg/semana puede comprometer tu masa muscular. Solo recomendado por períodos cortos.`

---

## 2I. VALIDACIÓN Y NAVEGACIÓN

- **Siguiente:** valida solo los campos del paso actual antes de avanzar. Si hay error, sacude el botón (Framer Motion `animate={{ x: [0, -8, 8, -8, 8, 0] }}`).
- **Atrás:** navega al paso anterior sin validar, conservando los datos ya ingresados.
- **Estado del wizard:** usa `useState` local con un objeto que acumula todos los campos. No se envía nada a la BD hasta el último paso.
- **Submit final:** en el último paso, el botón dice `"Crear mi plan"`. Al hacer click:
  1. Llama al endpoint `/api/onboarding` con el objeto completo.
  2. Muestra un estado de carga con el texto animado `"Generando tu plan personalizado..."`.
  3. Al resolver → redirige al dashboard.

---

## 2J. ACTUALIZACIÓN DEL PROMPT A GROQ

En `/api/onboarding/route.ts`, actualiza el prompt que se manda a Groq para incluir los nuevos datos. El prompt debe ser conciso (sin párrafos largos):

```typescript
const userContext = `
Usuario: ${age} años, ${sex}, ${currentWeightKg}kg, ${heightCm}cm.
Objetivo: ${goal}${goal === 'lose_fat' ? `, perder ${weeklyWeightGoalKg}kg/semana` : ''}.
Trabajo: ${jobType}. Sueño: ${sleepHours}h. Estrés: ${stressLevel}/5.
Dieta: ${dietType}. Restricciones: ${foodRestrictions || 'ninguna'}.
Suplementos: ${supplements.join(', ') || 'ninguno'}.
Equipo: ${equipment}. Nivel: ${experienceLevel}.
Limitaciones: ${physicalLimitations || 'ninguna'}.
`.trim();
```

Insertar `userContext` en el sistema del prompt de Groq como información de contexto. Los campos que sean `null` (usuarios que no llenaron el formulario extendido) se omiten con el fallback `|| 'no especificado'`.

---

## 2K. COMPATIBILIDAD CON USUARIOS EXISTENTES

- Todos los campos nuevos son `NULLABLE DEFAULT NULL` — ningún usuario existente se ve afectado.
- El endpoint `/api/onboarding` maneja `undefined`/`null` en todos los campos nuevos con fallbacks.
- El dashboard actual no debe cambiar en nada para usuarios que ya tienen plan generado.

---

## CHECKLIST DE ENTREGA — FASE 1

- [ ] Migración `0008_user_profile.sql` ejecuta sin errores
- [ ] `display_id` se genera al crear cuenta (Google y credenciales)
- [ ] El avatar aparece en el header del dashboard
- [ ] Click en avatar navega a ajustes
- [ ] El avatar fallback de iniciales funciona correctamente
- [ ] La subida de foto convierte a base64 y actualiza la BD
- [ ] El ID `#XXXXXX` se puede copiar con un click
- [ ] El nombre reemplaza al email en toda la UI
- [ ] `tsc --noEmit` sin errores · `npm run lint` limpio

## CHECKLIST DE ENTREGA — FASE 2

- [ ] Migración `0009_onboarding_extended.sql` ejecuta sin errores
- [ ] El wizard tiene 4-5 pasos según el objetivo del usuario
- [ ] Las animaciones de entrada/salida funcionan en ambas direcciones
- [ ] La barra de progreso se anima correctamente
- [ ] El paso 5 solo aparece si goal === 'lose_fat'
- [ ] El cálculo de semanas estimadas es correcto y reactivo
- [ ] La advertencia de 1 kg/semana aparece cuando corresponde
- [ ] El formulario completo llega correctamente al endpoint `/api/onboarding`
- [ ] El prompt a Groq incluye los nuevos campos de contexto
- [ ] Los usuarios existentes con plan generado no se ven afectados
- [ ] `tsc --noEmit` sin errores · `npm run lint` limpio
