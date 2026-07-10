# Training Day — Prompt: Link de tutorial en Focus Mode + notas mejoradas del reto de recuperación
> Entrega este archivo a Claude Code. Es un fix chico, no una fase nueva. Depende de que `WorkoutFocusMode.tsx`, `WorkoutCard.tsx` y `src/lib/recovery-routine.ts` ya existan (todos ya están implementados).

---

## CONTEXTO

Next.js 16, TypeScript, TailwindCSS v4, lucide-react. Dark mode: `slate-950` fondo, `lime-400` acento, `cyan-500` acento secundario.

## El problema

En `src/components/dashboard/WorkoutCard.tsx` (checklist antes de empezar), el nombre de cada ejercicio ya es un link clickeable que abre una búsqueda de Google vía `buildGoogleSearchUrl()` (línea ~37-40 de ese archivo), con ícono `ExternalLink` que aparece en hover.

Pero en `src/components/dashboard/WorkoutFocusMode.tsx` — la pantalla del timer activo, que se usa TANTO para entrenamientos reales COMO para el reto de recuperación (`RECOVERY_ROUTINE`) — el título del ejercicio (línea ~290, `<h1 className="text-3xl font-black uppercase tracking-tight text-white">{current.name}</h1>`) es texto plano, sin link. Es justo el momento donde más se necesita, porque ahí el usuario ya está intentando hacer el ejercicio.

Además, aunque se agregue el link, en hover con ícono no es un buen indicador en móvil (no hay hover táctil) — hace falta un texto explícito que diga que se puede tocar.

---

## FEATURE 1: Extraer y reutilizar el link de búsqueda

1. Crea `src/lib/exercise-search.ts` con la función que hoy vive solo en `WorkoutCard.tsx`:
   ```typescript
   export function buildGoogleSearchUrl(exerciseName: string): string {
     const query = encodeURIComponent(`como hacer ejercicio ${exerciseName} ejecucion video`);
     return `https://www.google.com/search?q=${query}`;
   }
   ```
2. En `WorkoutCard.tsx`, borra la definición local de `buildGoogleSearchUrl` y en su lugar impórtala de `@/lib/exercise-search`. No cambies el resto de su lógica ni su JSX.
3. En `WorkoutFocusMode.tsx`, importa la misma función y convierte el `<h1>` del título (línea ~290) en un link clickeable, mismo patrón visual que ya usa `WorkoutCard.tsx` (ícono `ExternalLink` de lucide-react, `target="_blank" rel="noopener noreferrer"`, `title="Buscar tutorial: {nombre}"`):
   ```tsx
   <a
     href={buildGoogleSearchUrl(current.name)}
     target="_blank"
     rel="noopener noreferrer"
     className="inline-flex items-center gap-2 text-3xl font-black uppercase tracking-tight text-white hover:text-cyan-400 transition-colors group"
     title={`Buscar tutorial: ${current.name}`}
   >
     {current.name}
     <ExternalLink size={18} className="opacity-40 group-hover:opacity-80 transition-opacity shrink-0" />
   </a>
   ```

---

## FEATURE 2: Hint visible de que el nombre es clickeable (no solo el ícono en hover)

Justo debajo del `<h1>` (antes o después de la línea de `current.notes`, a tu criterio de qué se ve mejor), agrega un texto pequeño y persistente (no depende de hover, se ve igual en móvil):

```tsx
<p className="text-xs text-slate-500 flex items-center gap-1">
  <Search size={11} className="shrink-0" />
  Toca el nombre del ejercicio para ver un tutorial
</p>
```

(Importa `Search` de `lucide-react`.) Este hint aplica a CUALQUIER ejercicio en Focus Mode, no solo a los estiramientos — soluciona el problema de raíz para toda la app.

---

## FEATURE 3: Notas mejoradas de la rutina de recuperación

En `src/lib/recovery-routine.ts`, reemplaza el `notes` de cada ejercicio con una instrucción real de cómo hacerlo, y además menciona explícitamente que se puede tocar el nombre para ver el tutorial (esto es un refuerzo extra específico de esta rutina, además del hint genérico de la Feature 2):

```typescript
export const RECOVERY_ROUTINE: WorkoutDay = {
  name: 'Recuperación Activa',
  focus: 'Movilidad y estiramiento',
  duration_minutes: 8,
  exercises: [
    {
      name: 'Estiramiento de isquiotibiales',
      sets: 1,
      reps: '30s por lado',
      rest_seconds: 10,
      notes: 'Siéntate con las piernas extendidas e inclínate hacia adelante desde la cadera, sin doblar la espalda. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Estiramiento de cuádriceps',
      sets: 1,
      reps: '30s por lado',
      rest_seconds: 10,
      notes: 'De pie, sujeta tu tobillo y lleva el talón hacia el glúteo manteniendo las rodillas juntas. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Movilidad de cadera (90/90)',
      sets: 1,
      reps: '45s por lado',
      rest_seconds: 10,
      notes: 'Siéntate con ambas piernas dobladas a 90°, una hacia adelante y otra hacia atrás, y rota de un lado a otro. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Estiramiento de pecho y hombros',
      sets: 1,
      reps: '30s por lado',
      rest_seconds: 10,
      notes: 'Entrelaza las manos detrás de la espalda y abre el pecho, elevando ligeramente los brazos. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Respiración diafragmática',
      sets: 1,
      reps: '60s',
      rest_seconds: 0,
      notes: 'Inhala 4s por la nariz llenando el abdomen, exhala 6s por la boca. Toca el nombre del ejercicio para ver cómo se hace.',
    },
  ],
};
```

---

## Checklist de verificación
- [ ] `buildGoogleSearchUrl` vive en un solo lugar (`src/lib/exercise-search.ts`) e importada desde `WorkoutCard.tsx` y `WorkoutFocusMode.tsx` — sin duplicar la función
- [ ] En Focus Mode, tocar el nombre del ejercicio abre la búsqueda en una pestaña nueva, para entrenamientos normales Y para el reto de recuperación
- [ ] El hint "Toca el nombre..." se ve siempre (no solo en hover), en cualquier ejercicio de Focus Mode
- [ ] Las notas de `RECOVERY_ROUTINE` explican cómo hacer cada estiramiento y mencionan que se puede tocar el nombre
- [ ] `npm run build` sin errores de TypeScript
- [ ] No se rompe el checklist existente de `WorkoutCard.tsx` (el link ahí sigue funcionando igual que antes)
