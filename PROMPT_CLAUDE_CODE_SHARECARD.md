# Training Day — Prompt: Share Card Motivacional

> Entrega este archivo a Claude Code. Implementa todo de una vez ya que es una sola feature autocontenida.

---

## CONTEXTO

Eres un ingeniero fullstack experto trabajando en **Training Day** (PWA de fitness).
Stack: Next.js 16 App Router, PostgreSQL raw, Groq SDK (`llama-3.3-70b-versatile`), NextAuth v5, TailwindCSS v4, Framer Motion 12, `html-to-image` (instálalo si no está en package.json).

Paleta de colores estricta (dark mode siempre):
- Fondo: `#020617` (slate-950)
- Cards: `#0f172a` (slate-900)
- Acento principal: `#a3e635` (lime-400)
- Acento secundario: `#06b6d4` (cyan-500)
- Texto principal: `#f8fafc` (slate-50)
- Texto apagado: `#475569` (slate-500)

Lee `node_modules/next/dist/docs/` antes de escribir cualquier código Next.js.

---

## FEATURE: Share Card Motivacional

Cuando el usuario completa todos sus objetivos del día (workout + meals + agua) **o** rompe un PR de peso en un ejercicio, aparece un overlay con una tarjeta diseñada para compartir en redes. La tarjeta tiene una frase motivacional corta generada por IA y los stats del día. El usuario puede compartirla o descargarla directamente como imagen PNG.

---

## 1. ENDPOINT — `/api/motivational-quote`

Crea `src/app/api/motivational-quote/route.ts`.

**Request body:**
```typescript
{
  achievementType: 'day_complete' | 'pr_broken';
  streakDays: number;
  workoutFocus: string; // ej. "Pecho y Tríceps"
  prExercise?: string;  // solo si achievementType === 'pr_broken'
}
```

**Lógica:**
- Autenticar con `getServerSession`. Si no hay sesión → 401.
- Llamar a Groq con este prompt (mantenlo exacto, está optimizado para usar el mínimo de tokens):

```
// Para day_complete:
`Genera una frase motivacional en español. Máximo 6 palabras. Solo mayúsculas. Sin signos de exclamación. Estilo agresivo y directo. Contexto: entrenamiento de ${workoutFocus}, racha de ${streakDays} días.`

// Para pr_broken:
`Genera una frase motivacional en español. Máximo 6 palabras. Solo mayúsculas. Sin signos de exclamación. Estilo agresivo y directo. Contexto: nuevo récord personal en ${prExercise}.`
```

- Configurar en la llamada a Groq: `max_tokens: 20`, `temperature: 0.8` para ahorrar tokens.
- Devuelve: `{ quote: string }` — solo la frase, sin comillas ni puntuación extra.
- Si Groq falla, devuelve un fallback hardcodeado según el tipo:
  - `day_complete`: `"HOY GANASTE EL DÍA"`
  - `pr_broken`: `"NUEVO LÍMITE ESTABLECIDO"`

---

## 2. COMPONENTE — `ShareAchievementCard.tsx`

Crea `src/components/dashboard/ShareAchievementCard.tsx` como componente client (`'use client'`).

### Props
```typescript
interface ShareAchievementCardProps {
  achievementType: 'day_complete' | 'pr_broken';
  quote: string;
  stats: {
    workoutFocus: string;
    exercisesCompleted: number;
    exercisesTotal: number;
    waterLiters: number;
    mealsCompleted: number;
    mealsTotal: number;
    streakDays: number;
    prExercise?: string;
    prWeightKg?: number;
    prReps?: number;
  };
  date: string; // ej. "29 JUN 2026"
  onClose: () => void;
}
```

### Layout del overlay
- Overlay fullscreen `fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center`
- Animación de entrada con Framer Motion: `initial={{ opacity: 0, scale: 0.9 }}` → `animate={{ opacity: 1, scale: 1 }}`

### La tarjeta captureable (el `ref` va aquí)
Dimensiones fijas: `w-[320px]` con fondo `bg-slate-900`, borde `border border-slate-800`, `rounded-2xl`, `p-6`.
No usar clases responsive dentro de la tarjeta — dimensiones fijas para que la captura sea consistente.

**Estructura interna de la tarjeta (de arriba a abajo):**

```
┌─────────────────────────────────────┐
│  ⚡ TRAINING DAY          [tipo]    │  ← header: logo text en lime-400, badge en cyan-500
│                                     │
│                                     │
│   HOY                               │  ← frase motivacional
│   GANASTE                           │     tipografía: font-black, text-5xl, leading-none
│   EL DÍA.                          │     palabras alternas: lime-400 sólido / outline cyan
│                                     │
│  ─────────────────────────────────  │  ← divider slate-800
│                                     │
│  Pecho y Tríceps                    │  ← workoutFocus, text-sm text-slate-400
│                                     │
│  [✓ 6/6 ejercicios] [💧 2.5L]      │  ← stat chips
│  [🍽 4/4 comidas]   [🔥 7 días]    │
│                                     │
│  ─────────────────────────────────  │
│            29 JUN 2026              │  ← fecha centrada, text-xs text-slate-600
└─────────────────────────────────────┘
```

**Efecto tipográfico de la frase:**
- Divide la frase en palabras con `.split(' ')`
- Palabras en posición par (0, 2, 4...): `text-lime-400` sólido, `font-black`
- Palabras en posición impar (1, 3, 5...): `text-transparent` + `[-webkit-text-stroke:2px_#06b6d4]` (outline cyan-500)
- Cada palabra en su propio `<span>` en bloque (`block` o `w-full`)

**Stat chips:**
- Fondo `bg-slate-800`, `rounded-full`, `px-3 py-1`, `text-xs`
- Valor numérico en `text-lime-400 font-bold`
- Grid de 2 columnas con `gap-2`

**Badge de tipo en el header:**
- `day_complete` → `"DÍA COMPLETO"` con bg `lime-400/10` text `lime-400`
- `pr_broken` → `"NUEVO PR 🏆"` con bg `cyan-500/10` text `cyan-500`

---

## 3. BOTONES DE ACCIÓN (fuera de la tarjeta captureable)

Debajo de la tarjeta, dentro del overlay pero fuera del `ref`:

```
[Compartir imagen]    [Cerrar]
```

### Botón "Compartir imagen"
- Estilo: `bg-lime-400 text-slate-950 font-black rounded-xl px-6 py-3`
- Al hacer click, ejecuta esta lógica en orden:

```typescript
import { toPng } from 'html-to-image';

async function handleShare() {
  if (!cardRef.current) return;
  
  // 1. Capturar la tarjeta como PNG
  const dataUrl = await toPng(cardRef.current, {
    pixelRatio: 2,          // alta resolución
    backgroundColor: '#0f172a'  // slate-900, por si hay transparencias
  });

  // 2. Convertir a Blob y File
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], 'training-day.png', { type: 'image/png' });

  // 3a. Web Share API (funciona en móvil y algunos desktop modernos)
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'Mi logro en Training Day',
      });
      return;
    } catch {
      // usuario canceló o falló → fallback
    }
  }

  // 3b. Fallback: descarga directa como PNG
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `training-day-${Date.now()}.png`;
  a.click();
}
```

**Importante:** el archivo se comparte/descarga siempre como PNG. Nunca como HTML. El usuario nunca ve ni descarga código.

### Botón "Cerrar"
- Estilo: `border border-slate-700 text-slate-400 rounded-xl px-6 py-3`
- Llama `onClose()`

---

## 4. INTEGRACIÓN EN EL DASHBOARD

### En `src/app/dashboard/actions.ts` o `page.tsx`
Cuando se detecte que el usuario acaba de completar los 3 objetivos del día por primera vez (comparar estado anterior vs actual), llama al endpoint `/api/motivational-quote` y pasa el resultado al componente del overlay.

### En `DashboardTabs.tsx`
- Añade estado: `const [shareCard, setShareCard] = useState<ShareCardData | null>(null)`
- Cuando se complete el workout (al llamar `finalizeWorkout`), verifica si también están completadas meals y agua. Si sí → fetcha la frase y abre la card.
- Cuando se detecte PR roto (si ya está implementado el sistema de pesos de Fase 2), también abre la card con `achievementType: 'pr_broken'`.
- Renderiza `{shareCard && <ShareAchievementCard ... onClose={() => setShareCard(null)} />}` al final del componente.

---

## 5. INSTALACIÓN

Si `html-to-image` no está en `package.json`, instálalo:
```bash
npm install html-to-image
```

---

## CHECKLIST DE ENTREGA

- [ ] `/api/motivational-quote` responde correctamente y usa `max_tokens: 20`
- [ ] La tarjeta se ve correctamente con los colores de la app (slate-950/900, lime-400, cyan-500)
- [ ] El efecto outline/sólido alternado funciona en la frase motivacional
- [ ] `toPng()` captura la tarjeta completa sin cortes ni fondos transparentes
- [ ] El botón "Compartir imagen" abre Web Share API en móvil con el PNG adjunto
- [ ] El fallback descarga el PNG correctamente en desktop (sin abrir HTML, solo el archivo de imagen)
- [ ] El overlay se abre al completar los 3 objetivos del día
- [ ] `tsc --noEmit` sin errores
- [ ] `npm run lint` limpio
- [ ] El resto del dashboard sigue funcionando igual
