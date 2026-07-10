# Training Day — Prompt: Fix de raíz — la suma de macros consumidos está mal calculada
> Entrega este archivo a Claude Code. Es un fix de un bug de datos fundamental que existe desde el inicio del proyecto y afecta 3 partes distintas de la app a la vez. Lee todo el diagnóstico antes de tocar código — el fix correcto es un cambio de modelo de datos, no un parche visual.

---

## Sugerencia de modelo

Para este prompt específico, usa **Claude Opus** en vez de Sonnet en Claude Code. La razón: no es un bug aislado en un archivo — es un dato mal modelado desde el principio (`meals_completed` es solo un número, no dice CUÁLES comidas se marcaron) que se usa incorrectamente en 3 lugares independientes (`NutritionCard.tsx`, `src/lib/league.ts`, `src/app/dashboard/aperitivos/page.tsx`). Hay que cambiar el modelo de datos y actualizar los 3 consumidores de forma consistente, sin romper los otros lugares que SÍ dependen legítimamente solo del conteo (contratos semanales, cálculo de racha). Ese tipo de refactor con múltiples puntos de consistencia cruzada es donde un modelo más cuidadoso reduce mucho el riesgo de dejar un cuarto lugar sin arreglar o de romper algo que ya funcionaba.

---

## CONTEXTO

Next.js 16, PostgreSQL vía `pg` Pool (queries raw), TypeScript. Dark mode: `slate-950` fondo, `cyan-500` acento de Aperitivos, `lime-400` acento principal.

## Diagnóstico (ya confirmado leyendo el código, no es una hipótesis)

`daily_logs.meals_completed` es un `INTEGER` (0-4) que solo dice **cuántas** comidas se marcaron como completadas — nunca dice **cuáles**. Pero en `NutritionCard.tsx` el usuario puede marcar/desmarcar CUALQUIER combinación de las 4 comidas (desayuno, comida, cena, snack) de forma independiente, no en orden fijo.

Tres lugares distintos, al necesitar saber "qué comió", asumen que las primeras N comidas EN ORDEN FIJO (`breakfast, lunch, dinner, snack`) son las que se marcaron — eso es correcto solo si el usuario las marca en ese orden exacto sin saltarse ninguna. En cuanto marca, por ejemplo, solo la cena y el snack (2 comidas, pero no las 2 primeras), estos 3 lugares calculan mal:

1. **`src/components/dashboard/NutritionCard.tsx`** (línea ~183-184): al recargar la página, reconstruye qué comidas están marcadas con `MEAL_KEYS.map((_, i) => i < mealsCompleted)` — literalmente "las primeras N". Comentario del propio código: `// Initialize checked meals from the DB count (first N meals checked)`.
2. **`src/lib/league.ts`**, función `awardMacroXpForToday` (línea ~465 aprox.): `MEAL_SLOTS.slice(0, mealsCompleted).map((slot) => todayDiet[slot])` — misma asunción, para decidir si se otorga el XP de macros de la Liga.
3. **`src/app/dashboard/aperitivos/page.tsx`** (línea ~50-59): `MEAL_SLOTS.slice(0, mealsCompleted)` — misma asunción, para calcular `consumed` que alimenta `MacroRings` (esta es la pantalla que le dice al usuario "te pasaste de macros").

Esto explica los 3 síntomas que describiste: la suma no cuadra al marcar comidas, a veces se pasa de macros sin que sea real, y afecta la regla de XP de la Liga de "cierra tus macros sin pasarte" — son el mismo bug en 3 sitios.

---

## El fix: guardar CUÁLES comidas se marcaron, no solo cuántas

### FEATURE 1: Migración

```sql
-- Fuente de verdad de qué comidas se marcaron hoy (no solo cuántas).
-- meals_completed (INTEGER) se conserva como conteo derivado — lo siguen
-- usando contracts.ts (umbral de 4) y computeStreak (¿hubo actividad?), que
-- solo necesitan el número, no cuáles. NO se elimina esa columna.
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS completed_meals JSONB NOT NULL DEFAULT '[]';
```

### FEATURE 2: Tipos

En `src/types/dashboard.ts`, en `DailyLogData` (línea ~28-31), agrega:
```typescript
completed_meals: MealSlot[];
```

### FEATURE 3: `updateMealsCompleted` ahora recibe CUÁLES, no cuántas

En `src/app/dashboard/actions.ts`, cambia la firma de `updateMealsCompleted` (línea ~98-107 aprox.):
```typescript
export async function updateMealsCompleted(mealKeys: MealSlot[]): Promise<void> {
  const userId = await getAuthenticatedUserId();

  // Valida contra los 4 slots conocidos y deduplica (defensivo).
  const validKeys = Array.from(new Set(mealKeys)).filter((k): k is MealSlot =>
    (['breakfast', 'lunch', 'dinner', 'snack'] as MealSlot[]).includes(k)
  );

  await pool.query(
    `INSERT INTO daily_logs (user_id, log_date, meals_completed, completed_meals, day_started_at)
     VALUES ($1, CURRENT_DATE, $2, $3::jsonb, NOW())
     ON CONFLICT (user_id, log_date) DO UPDATE SET
       meals_completed = $2,
       completed_meals = $3::jsonb,
       day_started_at = COALESCE(daily_logs.day_started_at, NOW())`,
    [userId, validKeys.length, JSON.stringify(validKeys)]
  );

  await awardMacroXpForToday(pool, userId);
  revalidatePath('/dashboard');
}
```
(Si la función ya tenía otro nombre de columna o el `day_started_at` no existe todavía en tu rama porque el prompt de anti-trampa de la Liga no se ha corrido, omite esa columna del INSERT/UPDATE — no es parte de este fix.)

Busca TODOS los lugares del código que llaman `updateMealsCompleted(algúnNúmero)` y actualízalos para que en su lugar arme y pase el arreglo real de `MealSlot[]` que está marcado (el más importante es `NutritionCard.tsx`, ver Feature 5).

### FEATURE 4: `awardMacroXpForToday` en `src/lib/league.ts` usa el arreglo real

Reemplaza la query que solo trae `meals_completed` para que también traiga `completed_meals`, y usa ese arreglo directo en vez de `MEAL_SLOTS.slice(...)`:
```typescript
const logResult = await executor.query<{ meals_completed: number; completed_meals: MealSlot[] }>(
  `SELECT meals_completed, completed_meals FROM daily_logs WHERE user_id = $1 AND log_date = CURRENT_DATE`,
  [userId]
);
// ...
const mealsCompleted = Number(logResult.rows[0]?.meals_completed ?? 0);
const completedSlots: MealSlot[] = logResult.rows[0]?.completed_meals ?? [];
const completedMeals: MealItem[] = completedSlots
  .map((slot) => todayDiet?.[slot])
  .filter((m): m is MealItem => Boolean(m));
```
Borra la línea vieja `MEAL_SLOTS.slice(0, mealsCompleted).map(...)`.

### FEATURE 5: `NutritionCard.tsx` — la fuente de verdad del checked state

- Cambia el prop de inicialización: en vez de `mealsCompleted: number` para reconstruir el estado, recibe `completedMeals: MealSlot[]` (nuevo prop) y usa:
  ```typescript
  const [checkedMeals, setCheckedMeals] = useState<boolean[]>(
    MEAL_KEYS.map(({ key }) => completedMeals.includes(key))
  );
  ```
- En `toggleMeal` (línea ~189-198), en vez de solo calcular `newCount`, arma el arreglo real de keys marcadas y pásalo:
  ```typescript
  function toggleMeal(index: number) {
    const next = [...checkedMeals];
    next[index] = !next[index];
    setCheckedMeals(next);
    const newKeys = MEAL_KEYS.filter((_, i) => next[i]).map((m) => m.key);
    onMealsChange?.(newKeys);
    startTransition(() => {
      updateMealsCompleted(newKeys);
    });
  }
  ```
- El resto de la lógica de `consumed` (línea ~209-224, cálculo local para mostrar en pantalla) no cambia — ya usaba `checkedMeals` real en memoria, que ahora también será correcto tras recargar la página.

### FEATURE 6: Plumbing de `completed_meals` desde el servidor hasta el componente

- `src/app/dashboard/page.tsx`: en el SELECT que trae el log de hoy (línea ~133-134, el que hoy trae `meals_completed`), agrega `completed_meals` a la lista de columnas, y al construir `dailyLog` (línea ~189-191) agrega `completed_meals: rawLog.completed_meals ?? []`.
- `src/components/dashboard/DashboardTabs.tsx`: agrega un estado `const [liveCompletedMeals, setLiveCompletedMeals] = useState<MealSlot[]>(dailyLog.completed_meals ?? [])`, pásalo a `NutritionCard` como `completedMeals={liveCompletedMeals}`, y actualiza el callback (línea ~357, `onMealsChange={(v) => setLiveMeals(v)}`) para que reciba el arreglo y derive ambas cosas:
  ```typescript
  onMealsChange={(mealKeys: MealSlot[]) => {
    setLiveCompletedMeals(mealKeys);
    setLiveMeals(mealKeys.length);
  }}
  ```
  (`liveMeals` se sigue usando tal cual para `calcLiveProgress`, que solo necesita el conteo — no cambies esa función.)

### FEATURE 7: `src/app/dashboard/aperitivos/page.tsx` usa el arreglo real

Reemplaza el SELECT de la línea ~29 para traer también `completed_meals`, y sustituye la lógica de la línea ~50-59:
```typescript
const completedSlots: MealSlot[] = logResult.rows[0]?.completed_meals ?? [];
let completedMeals: MealItem[] = completedSlots
  .map((slot) => todayDiet?.[slot])
  .filter((m): m is MealItem => Boolean(m));
```
Borra la línea vieja basada en `MEAL_SLOTS.slice(0, mealsCompleted)`.

---

## Lo que NO debe cambiar
- `src/lib/contracts.ts` (`isDayAchieved` para `meals_streak`, `MEALS_DAY_THRESHOLD`) sigue usando el conteo `meals_completed` tal cual — solo necesita saber si llegó a 4, no cuáles. No lo toques.
- `computeStreak` en `src/lib/dates.ts` sigue usando `meals_completed > 0` como señal de actividad — no lo toques.
- Cualquier otro lugar que solo muestre "X/4 comidas" puede seguir leyendo `meals_completed` (el conteo derivado sigue siendo correcto porque ahora se calcula como `validKeys.length` en cada guardado).

---

## Checklist de verificación
- [ ] Marcar comidas en CUALQUIER orden (ej. solo cena y snack) muestra la suma de macros correcta inmediatamente
- [ ] Recargar la página después de marcar comidas en orden no-secuencial conserva exactamente las mismas comidas marcadas (no se "reordenan" a las primeras N)
- [ ] La pantalla de Aperitivos (`MacroRings`) ya no marca "te pasaste" incorrectamente cuando en realidad las comidas marcadas no exceden el objetivo
- [ ] El XP de macros de la Liga (`awardMacroXpForToday`) evalúa las comidas realmente marcadas, no una suposición
- [ ] Los contratos semanales de tipo "comidas" y el cálculo de racha siguen funcionando igual que antes (no dependen de cuáles, solo de cuántas)
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna otra feature existente se rompe
