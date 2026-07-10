# Prompt para Claude Code — Función "Aperitivos" (macros + catálogo colaborativo)

> Trabaja **una fase a la vez**. No empieces la Fase 2 hasta que la Fase 1 esté
> completa, probada y yo te lo confirme. Al terminar cada fase, párate y dame un
> resumen de los archivos tocados y cómo probarlo.

## Contexto del proyecto (respétalo)

- **Next.js 16 / React 19**, App Router. Lee las guías en `node_modules/next/dist/docs/`
  antes de escribir código de routing/server (esta versión tiene breaking changes).
- **Postgres con `pg`** (SQL crudo, NO Drizzle para queries). Pool en `src/lib/db.ts`
  (`import pool from '@/lib/db'`, y `withTransaction` para escrituras multi-paso).
- **Migraciones SQL secuenciales e idempotentes** en `db/migrations/` (`CREATE TABLE IF NOT EXISTS`,
  `CREATE INDEX IF NOT EXISTS`). La siguiente es `0006`. Se aplican con `npm run db:migrate`.
- **Server actions** en `src/app/dashboard/actions.ts` (patrón: `'use server'`,
  `getAuthenticatedUserId()`, `revalidatePath('/dashboard')`).
- **Validación con Zod** (ver `src/lib/validation.ts`).
- **IA con Groq** (`src/lib/ai.ts`, modelo `llama-3.3-70b-versatile`). NO la necesitamos
  para esta función: los macros objetivo ya vienen de la dieta.
- **Tipos** en `src/types/dashboard.ts`. La dieta ya expone
  `daily_calories` y `macros: { protein_g, carbs_g, fat_g }`.
- **UI**: Tailwind 4, lucide-react, framer-motion. Estética dark (slate-900 / lime-400 /
  cyan-400). Reusa el patrón SVG de `src/components/dashboard/StreakRing.tsx`.
- **Tests** con Vitest (`npm run test`). Agrega tests para la lógica de cálculo.
- Idioma de UI y comentarios: **español**.

## Decisiones ya tomadas (no las cambies)

1. Los **3 anillos** (proteína, carbos, grasa) muestran **el total del día**:
   objetivo = macro diario de la dieta activa; consumido = (macros de comidas marcadas
   como completadas) + (aperitivos registrados en `food_logs`). Estado del anillo:
   verde (< 85%), ámbar (85–100%), rojo (> 100%, "estás afectando tu plan").
2. **Fase 1 usa entrada manual del código de barras** (un input numérico). NADA de
   cámara todavía (eso es Fase 3, no incluida aquí).
3. Lookup en cascada: **BD local → Open Food Facts**. API pública gratis sin key:
   `GET https://world.openfoodfacts.org/api/v2/product/{barcode}.json`.
   Normaliza nutrientes **por 100 g** (campos `nutriments`: `energy-kcal_100g`,
   `proteins_100g`, `carbohydrates_100g`, `fat_100g`; nombre `product_name`, marca `brands`).

---

## FASE 1 — Pantalla de macros + registrar aperitivo (entrada manual)

### 1. Migración `db/migrations/0006_food.sql`
Crea (idempotente) dos tablas:

`food_products` (catálogo compartido):
- `id UUID PK DEFAULT uuid_generate_v4()`
- `barcode TEXT UNIQUE NOT NULL`
- `name TEXT NOT NULL`, `brand TEXT`
- `serving_size_g NUMERIC(7,2)` (nullable)
- `calories NUMERIC(7,2) NOT NULL`, `protein_g NUMERIC(7,2) NOT NULL`,
  `carbs_g NUMERIC(7,2) NOT NULL`, `fat_g NUMERIC(7,2) NOT NULL`  ← **por 100 g**
- `source TEXT NOT NULL DEFAULT 'user'` (`'off'` | `'user'`)
- `created_by UUID REFERENCES users(id) ON DELETE SET NULL`
- `verified BOOLEAN NOT NULL DEFAULT FALSE`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

`food_logs` (consumo por usuario/día):
- `id UUID PK DEFAULT uuid_generate_v4()`
- `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `log_date DATE NOT NULL DEFAULT CURRENT_DATE`
- `product_id UUID REFERENCES food_products(id) ON DELETE SET NULL` (nullable)
- `name TEXT NOT NULL` (snapshot)
- `quantity_g NUMERIC(7,2) NOT NULL`
- `calories NUMERIC(7,2) NOT NULL`, `protein_g NUMERIC(7,2) NOT NULL`,
  `carbs_g NUMERIC(7,2) NOT NULL`, `fat_g NUMERIC(7,2) NOT NULL` ← **ya calculados para esa cantidad**
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Índice: `idx_food_logs_user_date ON food_logs(user_id, log_date DESC)`
- Índice: `idx_food_products_barcode ON food_products(barcode)`

### 2. Tipos (`src/types/dashboard.ts`)
Agrega `FoodProduct`, `FoodLog`, `MacroTotals { calories, protein_g, carbs_g, fat_g }`,
y un tipo para el resultado del lookup `FoodLookupResult` (producto encontrado o `null`).

### 3. API route `src/app/api/food/lookup/route.ts`
- `GET ?barcode=...`. Valida el barcode con Zod (solo dígitos, 8–14).
- Cascada: 1) busca en `food_products`; 2) si no, llama a Open Food Facts con
  `fetch` (timeout ~8s, maneja `status:0`/no encontrado). Si OFF lo trae, **inserta en
  `food_products`** con `source='off'` (`ON CONFLICT (barcode) DO NOTHING`) y devuélvelo.
- Si no se encuentra en ningún lado, responde `{ found: false }` (la Fase 2 lo usará).
- Requiere sesión autenticada. Maneja errores con try/catch + `logError`.

### 4. Lógica de cálculo (`src/lib/food.ts`, con tests)
- `scaleNutrients(per100g, quantity_g)` → nutrientes para la cantidad consumida.
- `sumMacros(foodLogs, completedMeals)` → `MacroTotals` consumidos del día.
- `ringState(consumed, target)` → `'ok' | 'near' | 'over'` según los umbrales.
- Tests Vitest para estas tres funciones (incluye bordes: target 0, cantidad 0).

### 5. Server actions (`src/app/dashboard/actions.ts`)
- `addFoodLog({ productId, name, quantityG, per100g })`: calcula nutrientes con
  `scaleNutrients`, inserta en `food_logs`, `revalidatePath('/dashboard')`.
- `deleteFoodLog(id)`: borra solo si pertenece al usuario.
- `getTodayFoodLogs()` (o inclúyelo en el loader del dashboard): lista del día.

### 6. UI
- `src/components/dashboard/MacroRings.tsx`: 3 anillos SVG (reusa lógica de `StreakRing`),
  cada uno proteína/carbos/grasa con su color, % y estado (verde/ámbar/rojo) + leyenda
  "consumido / objetivo (g)". Muestra el aviso cuando algún macro está en `over`.
- `src/components/dashboard/FoodScanner.tsx`: input numérico para el código de barras +
  botón "Buscar" → llama a `/api/food/lookup`. Muestra la tabla nutrimental (calorías,
  proteína, carbos, grasa por 100 g) y un campo de cantidad (g). Botón **"Agregar"** →
  `addFoodLog`. Si `found:false`, muestra un CTA "Producto no encontrado — agrégalo"
  (deshabilitado/placeholder en Fase 1; se conecta en Fase 2).
- `src/app/dashboard/aperitivos/page.tsx`: server component que carga macros objetivo +
  `food_logs` del día, renderiza `MacroRings`, `FoodScanner` y la lista de aperitivos del
  día (con botón borrar). Enlázala desde `DashboardTabs.tsx`.

### Entregable Fase 1
Migración + lookup funcionando con entrada manual, anillos reflejando el consumo total,
agregar/borrar aperitivo, y tests verdes (`npm run test`, `npm run lint`, `npm run build`).
**Párate aquí y dame el resumen.**

---

## FASE 2 — Catálogo alimentado por usuarios (solo tras aprobar Fase 1)

### 1. Server action `createFoodProduct`
- Entrada validada con Zod: `barcode` (8–14 dígitos), `name`, `brand?`, `serving_size_g?`,
  y nutrientes **por 100 g** (`calories, protein_g, carbs_g, fat_g`, todos ≥ 0).
- Inserta en `food_products` con `source='user'`, `created_by = userId`, `verified=false`.
- `ON CONFLICT (barcode) DO NOTHING`; si ya existía, devuelve el existente (evita duplicados).
- Devuelve el producto para que el flujo continúe directo a `addFoodLog`.

### 2. UI `src/components/dashboard/AddFoodModal.tsx`
- Se abre desde el CTA "Producto no encontrado" de `FoodScanner`.
- Formulario con el barcode prellenado + nombre, marca, tamaño de porción y la tabla
  nutrimental por 100 g. Validación en cliente y servidor (Zod).
- Al guardar: `createFoodProduct` → y enseguida permite **agregarlo al día** (`addFoodLog`),
  para que el usuario que lo creó también lo registre de una vez.
- Mensaje: "Gracias, este producto ya queda disponible para todos."

### 3. Robustez
- Maneja el caso de barcode duplicado (otro usuario lo creó en paralelo).
- Sanitiza/recorta strings; números no negativos y con tope razonable.
- (Opcional, si hay tiempo) flag para reportar datos incorrectos.

### Entregable Fase 2
Cuando un producto no está ni en la BD ni en Open Food Facts, el usuario lo agrega con su
tabla nutrimental y queda persistido; el siguiente usuario que escanee ese código ya lo
encuentra al instante. Tests + lint + build verdes. **Párate y dame el resumen.**

---

## Reglas generales para ambas fases
- No rompas funcionalidad existente del dashboard.
- Todo SQL parametrizado (`$1, $2...`), nunca interpolación de strings.
- Todas las acciones verifican sesión (`getAuthenticatedUserId`).
- Commits pequeños y descriptivos por paso.
- Si una decisión no está clara, pregúntame antes de improvisar.
