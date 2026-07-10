# Training Day — Prompt: Fix — el "objetivo diario" mostrado es el promedio semanal, no el de hoy
> Entrega este archivo a Claude Code. Es un bug DISTINTO al que ya arreglaste con `PROMPT_CLAUDE_CODE_FIX_SUMA_MACROS.md` (ese sí funcionó — arregló que se guardara CUÁLES comidas se marcan). Este es un segundo problema en la misma zona: el número contra el que se compara lo que comiste está mal.

---

## Diagnóstico (confirmado leyendo el código)

Cuando marcas TODAS las comidas del día, la suma real (ej. 1450 kcal) no coincide con el "objetivo" mostrado arriba (ej. 1421 kcal) — aunque ya no hay ninguna ambigüedad de cuáles comidas se marcaron (están las 4). La suma en sí está bien calculada; el número contra el que se compara está mal.

`src/lib/plan-validation.ts`, función `validateDiet` (línea ~203-233): calcula `daily_calories` como el **PROMEDIO de los 7 días de la semana**, y tolera que cada día individual varíe hasta un 12% de ese promedio (`dayTol = max(50, avg * 0.12)`, línea 220). O sea: por diseño, el plan generado puede tener, por ejemplo, lunes con 1450 kcal reales y martes con 1390 kcal reales, y a ambos se les muestra el mismo "objetivo" de 1421 (el promedio) — que nunca es exactamente igual a ningún día real.

Esto contradice lo que el propio prompt de generación le pide a la IA en `src/app/api/onboarding/route.ts` (línea ~49) y `src/app/api/recalculate/route.ts` (línea ~115): *"breakfast.calories + lunch.calories + dinner.calories + snack.calories = daily_calories"* — la intención original era que CADA día sumara exactamente `daily_calories`. Pero como la IA no siempre lo cumple al 100%, `validateDiet` es tolerante (para no rechazar planes válidos por variaciones menores) y termina mostrando un promedio en vez del objetivo real de cada día.

Tres lugares usan ese promedio (`dietData.daily_calories` / `dietData.macros`) como si fuera "el objetivo de HOY", cuando debería ser la suma real de las 4 comidas planeadas de HOY específicamente:
1. `src/app/dashboard/page.tsx` (línea ~166-167): `dailyCalories = dietData.daily_calories`, `macros = dietData.macros`
2. `src/app/dashboard/aperitivos/page.tsx` (línea ~45-46): mismo patrón
3. `src/lib/league.ts`, función `awardMacroXpForToday` (línea ~517): `const target: MacroTotals = { calories: dietData.daily_calories ?? 0, ...dietData.macros };` — esto también significa que el XP de "cerraste tus macros" de la Liga se evalúa contra el número equivocado.

---

## El fix: el objetivo de cada día es la suma de SUS PROPIAS 4 comidas, no el promedio semanal

Esto garantiza matemáticamente que si marcas las 4 comidas de hoy, lo consumido y el objetivo mostrado sean EXACTAMENTE el mismo número siempre — ya no dependen de qué tan bien la IA promedió la semana.

### FEATURE 1: Helper compartido en `src/lib/food.ts`

```typescript
import type { DietDay, MacroTotals } from '@/types/dashboard';

/**
 * Suma de las 4 comidas PLANEADAS de un día específico (el objetivo real de
 * ESE día, no el promedio semanal de `dietData.daily_calories`/`macros`).
 * Reusa `sumMacros` con un solo "food log" vacío.
 */
export function dayPlannedTotals(day: DietDay | null): MacroTotals {
  if (!day) return { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  return sumMacros([], [day.breakfast, day.lunch, day.dinner, day.snack]);
}
```

### FEATURE 2: `src/app/dashboard/page.tsx`

Reordena para calcular `todayDiet` primero y derivar el objetivo de ahí (líneas ~166-168 actuales):
```typescript
todayDiet = dietData.days?.[todayKey] ?? null;
const todayTargetTotals = dayPlannedTotals(todayDiet);
dailyCalories = todayTargetTotals.calories;
macros = { protein_g: todayTargetTotals.protein_g, carbs_g: todayTargetTotals.carbs_g, fat_g: todayTargetTotals.fat_g };
```
Elimina las líneas viejas `dailyCalories = dietData.daily_calories ?? 0;` y `macros = dietData.macros ?? null;`.

### FEATURE 3: `src/app/dashboard/aperitivos/page.tsx`

Mismo cambio: calcula `todayDiet` primero (ya existe en el código, línea ~48), y deriva `dailyCalories`/`target` de `dayPlannedTotals(todayDiet)` en vez de `dietData.daily_calories`/`dietData.macros`.

### FEATURE 4: `src/lib/league.ts`, `awardMacroXpForToday`

Reemplaza la línea 517:
```typescript
const target = dayPlannedTotals(todayDiet);
```
(Ya existe `todayDiet` calculado justo arriba, línea 501 — bórrala solo si haces la sustitución en el mismo punto, no la dupliques.)

---

## Lo que NO debe cambiar

- `dietData.daily_calories` y `dietData.macros` (los campos guardados en la BD, derivados por `validateDiet` como promedio semanal) **no se eliminan** — pueden seguir siendo útiles en otros contextos donde "el promedio aproximado de la semana" sí es lo correcto a mostrar (si existiera algún resumen semanal). Este fix solo cambia qué número se usa específicamente para comparar "lo que como HOY" contra "lo que debía comer HOY".
- No toques `validateDiet` ni su tolerancia del 12% — esa tolerancia es intencional para no rechazar planes válidos de la IA por variaciones menores día a día. Con este fix, esa variación deja de ser un problema porque cada día se compara contra su propio objetivo real, no contra el promedio.

---

## Checklist de verificación
- [ ] Al marcar las 4 comidas del día, "consumido" y "objetivo" muestran EXACTAMENTE el mismo número de calorías, siempre, sin importar qué tan distinto sea ese día del promedio semanal
- [ ] Lo mismo aplica a proteína, carbos y grasa
- [ ] El XP de macros de la Liga (`awardMacroXpForToday`) evalúa contra el objetivo real del día, no el promedio semanal
- [ ] Un día con más o menos calorías planeadas que el promedio de la semana (dentro de la tolerancia del 12% de `validateDiet`) ya no muestra un objetivo incorrecto
- [ ] `npm run build` sin errores de TypeScript
- [ ] El fix anterior (cuáles comidas se marcan) sigue funcionando — no lo revirtió este cambio
