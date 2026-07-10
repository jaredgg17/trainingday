# Training Day — Prompt: La lista de súper no incluye todos los ingredientes del plan
> Entrega este archivo a Claude Code. Sugerencia de modelo: **Claude Opus** — cambia el esquema JSON que la IA debe devolver (rutina de generación en 3 prompts distintos: onboarding, recalculate, swap-meal) y agrega una capa de validación programática nueva; hay que mantener todo consistente entre los 3 endpoints sin romper la generación de planes existente.

---

## Diagnóstico (confirmado leyendo el código)

Hoy, cada comida (`MealItem` en `src/types/dashboard.ts`) solo tiene `{ name, calories, protein_g, carbs_g, fat_g }`. El campo `name` es texto libre donde la IA describe los ingredientes con gramajes EMBEBIDOS en la oración (ej. `"180g pechuga de pollo a la plancha + 150g arroz blanco + 200g brócoli al vapor"` — ver `src/app/api/onboarding/route.ts` línea ~153 y ~183-186).

La `shopping_list` (línea ~196-199 del mismo archivo) la genera la IA en un paso **completamente separado y sin ninguna conexión estructural** con las 28 comidas (7 días × 4 tiempos) que acaba de escribir como texto libre. No hay ningún campo, tipo o validación que obligue a que cada ingrediente mencionado en las comidas también aparezca en `shopping_list` — `validateShoppingList` (en `src/lib/plan-validation.ts`) solo valida que la ESTRUCTURA de cada renglón sea correcta (que tenga `ingredient`, `quantity`, `category`, `checked`), nunca que la lista esté completa contra lo que realmente se va a cocinar esa semana.

En otras palabras: la IA tiene que "recordar" de memoria, en la misma respuesta, cada ingrediente que ya escribió disperso en 28 descripciones de texto libre, y compilarlos todos en una lista aparte — es exactamente el tipo de tarea donde un modelo de lenguaje omite cosas, sobre todo ingredientes que aparecen una sola vez o en comidas menos "salientes". Esto ya nos pasó con los macros y las calorías en los dos fixes anteriores: cuando confiamos en que la IA calcule/recuerde algo por separado en vez de derivarlo programáticamente de una única fuente de verdad, aparecen inconsistencias.

---

## El fix: ingredientes estructurados por comida + lista de súper derivada/auto-completada, no solo generada

### FEATURE 1: Ingredientes estructurados en cada comida

En `src/types/dashboard.ts`, extiende `MealItem`:
```typescript
export interface MealIngredient {
  name: string;
  quantity: string; // ej. "180g", "1 pieza", "250ml"
}

export interface MealItem {
  name: string; // sigue siendo la descripción legible del platillo (sin cambios de uso en UI)
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  ingredients: MealIngredient[]; // NUEVO: desglose estructurado, fuente de verdad para la lista de súper
}
```

En `src/lib/plan-validation.ts`, actualiza `mealSchema` (línea ~30-36):
```typescript
export const mealIngredientSchema = z.object({
  name: z.string().min(1),
  quantity: z.string().min(1),
});

export const mealSchema = z.object({
  name: z.string().min(1),
  calories: z.coerce.number().min(0),
  protein_g: z.coerce.number().min(0),
  carbs_g: z.coerce.number().min(0),
  fat_g: z.coerce.number().min(0),
  ingredients: z.array(mealIngredientSchema).min(1),
});
```

### FEATURE 2: Actualiza los 3 prompts de generación para pedir `ingredients` por comida

En **`src/app/api/onboarding/route.ts`** (línea ~153 y el ejemplo JSON ~183-193): agrega instrucción explícita y el campo en el ejemplo:
```
3. En el campo "name" de cada comida, describe el platillo de forma legible. Además, en el nuevo campo "ingredients", desglosa CADA ingrediente de esa comida como un objeto { "name": "...", "quantity": "..." } — esta lista es la que se usa para construir la lista de súper, así que debe incluir absolutamente todo lo que lleva el platillo, sin omitir condimentos ni acompañamientos.
```
Ejemplo actualizado:
```json
"breakfast": {
  "name": "Avena con huevo y leche",
  "calories": 450, "protein_g": 30, "carbs_g": 50, "fat_g": 12,
  "ingredients": [
    { "name": "Avena tradicional", "quantity": "200g" },
    { "name": "Huevo entero", "quantity": "2 piezas (110g)" },
    { "name": "Leche descremada", "quantity": "250ml" }
  ]
}
```
Aplica el mismo patrón a los 3 ejemplos de comida que ya están en el prompt (breakfast/lunch/dinner/snack de "lunes").

Repite el mismo cambio en **`src/app/api/recalculate/route.ts`** (línea ~99, ~253, y el ejemplo JSON ~173-175 / donde tenga el ejemplo de `days`) y en **`src/app/api/swap-meal/route.ts`** (busca su ejemplo JSON de comida — genera alternativas usando el mismo `mealSchema`, así que también debe incluir `ingredients` en las 3 alternativas que devuelve, o `validateMealAlternatives` empezará a rechazar sus respuestas en cuanto actualices el schema).

### FEATURE 3: Lista de súper derivada y auto-completada (no solo generada por la IA)

Crea en `src/lib/plan-validation.ts` (o un nuevo `src/lib/shopping.ts` si prefieres separar responsabilidades — en ese caso impórtalo donde haga falta):

```typescript
import type { Diet, ShoppingItem } from './plan-validation'; // ajusta el import según dónde quede cada tipo

/** Normaliza un nombre de ingrediente para comparar (minúsculas, sin espacios extra). */
function normalizeIngredientName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Garantiza que la lista de súper cubra TODOS los ingredientes de las 28
 * comidas de la semana. Cualquier ingrediente que la IA haya omitido en
 * `shopping_list` se agrega automáticamente (categoría "Otros" si no se puede
 * inferir, cantidad tomada de su primera aparición) — así la lista queda
 * completa por construcción, sin depender de que la IA no se le olvide nada.
 */
export function completeShoppingList(diet: Diet, aiShoppingList: ShoppingItem[]): ShoppingItem[] {
  const existingNames = new Set(aiShoppingList.map((item) => normalizeIngredientName(item.ingredient)));
  const result = [...aiShoppingList];

  for (const day of DAYS) {
    const meals = diet.days[day];
    for (const meal of [meals.breakfast, meals.lunch, meals.dinner, meals.snack]) {
      for (const ing of meal.ingredients ?? []) {
        const key = normalizeIngredientName(ing.name);
        if (!existingNames.has(key)) {
          existingNames.add(key);
          result.push({
            ingredient: ing.name,
            quantity: ing.quantity,
            category: 'Otros',
            checked: false,
          });
        }
      }
    }
  }

  return result;
}
```

### FEATURE 4: Conecta el auto-completado en los 3 endpoints

En **`src/app/api/onboarding/route.ts`**, justo después de que `validateShoppingList(obj.shopping_list)` tenga éxito (línea ~247) y antes de persistir en la BD (línea ~365), reemplaza la lista validada por la versión completa:
```typescript
const completeList = completeShoppingList(dietValidated, shopping.data);
// usa `completeList` en el INSERT en vez de `shopping.data` directo
```
(Ajusta el nombre de la variable del diet ya validado según cómo se llame en ese archivo — debe ser el objeto `Diet` completo, con `days`, ya parseado.)

Repite exactamente lo mismo en **`src/app/api/recalculate/route.ts`** (línea ~325 y el INSERT de la línea ~359).

En **`src/app/api/swap-meal/route.ts`**: cuando el usuario cambia una comida, la nueva comida puede traer ingredientes que no estaban en la lista de súper original de esa semana. Después de guardar el swap, vuelve a correr `completeShoppingList` sobre el `diet_data` actualizado (con la comida ya sustituida) y el `shopping_list` actual guardado en BD, y actualiza la columna `shopping_list` con el resultado — así un swap nunca deja ingredientes nuevos fuera de la lista.

---

## Lo que NO debe cambiar
- El campo `name` de cada comida se mantiene igual para no romper cómo se muestra en `NutritionCard.tsx`, `WorkoutCard`-equivalentes de dieta, etc. `ingredients` es un campo NUEVO adicional, no un reemplazo.
- No relajes ni endurezcas la tolerancia de calorías de `validateDiet` — este fix es independiente de esos dos anteriores.
- No necesitas migración de base de datos: `diet_data` y `shopping_list` ya son JSONB, el nuevo campo `ingredients` simplemente empieza a aparecer en los planes generados a partir de ahora (los planes viejos ya guardados seguirán sin `ingredients` — está bien, `completeShoppingList` solo aplica a planes nuevos/recalculados; si quieres forzar que planes antiguos también se corrijan, dilo y se agrega una migración de datos aparte, pero no es necesario para resolver el síntoma hacia adelante).

---

## Checklist de verificación
- [ ] Un plan nuevo generado por onboarding incluye `ingredients` en las 28 comidas de la semana
- [ ] La `shopping_list` final incluye TODOS los ingredientes mencionados en esas 28 comidas, sin excepción (verifica manualmente cruzando unos cuantos platillos contra la lista)
- [ ] Recalcular el plan (`/api/recalculate`) también produce una lista completa
- [ ] Cambiar una comida (`/api/swap-meal`) agrega los ingredientes nuevos de la comida sustituta a la lista de súper si no estaban ya
- [ ] `validateMealAlternatives` sigue aceptando las respuestas de swap-meal (no falla por el nuevo campo requerido)
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente se rompe (generación de plan, macros, recalculate)
