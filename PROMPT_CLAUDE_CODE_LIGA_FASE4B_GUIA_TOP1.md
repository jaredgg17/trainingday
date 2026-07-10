# Training Day — Prompt Liga Social — Ajuste a FASE 4B (Guía para mantener/alcanzar el 1er lugar)
> Entrega este archivo a Claude Code DESPUÉS de que la Fase 4B (Clasificación de Liga) ya esté implementada. Es un detalle chico que se agrega a esa misma fase, no una fase nueva — no toca la Fase 4A ni adelanta nada de la Fase 4C (podio/premios).

---

## CONTEXTO

Eres un ingeniero fullstack experto trabajando en **Training Day**, PWA de fitness con Next.js 16 (App Router, Server Actions, RSC), PostgreSQL vía `pg` Pool (queries raw), Framer Motion 12, TailwindCSS v4, lucide-react. Dark mode siempre: `slate-950` fondo, `slate-900` cards, `lime-400` acento principal, `cyan-500` acento secundario.

### Piezas YA EXISTENTES que debes reutilizar (de la Fase 4B)
- `src/lib/league.ts` — tiene `XP_RULES = { workout: 50, macros: 30, water: 20, streak_bonus: 5 }`
- Tabla `weekly_xp_events` (`user_id`, `week_start_date`, `event_date`, `xp_type`, `xp_amount`)
- `getLeagueStandings()` en `src/app/dashboard/league-actions.ts` — ranking de ti + tus amigos por XP semanal
- Componente `src/components/dashboard/LeagueStandings.tsx` — la tabla de clasificación ya construida
- `getWeekStartDate()` / `localYmd()` de `src/lib/dates.ts`

### Regla del codebase
Toda Server Action que solo lee datos también empieza llamando a `getAuthenticatedUserId()`. Componentes client con `'use client'`. Todo texto en español.

---

## El problema a resolver

Ahora mismo la tabla de clasificación solo muestra los números — no le dice al usuario **qué acción concreta tomar hoy** para llegar al 1er lugar o para no perderlo. Hay que agregar un mensaje/guía visible arriba de la clasificación con esa información, calculada a partir de lo que YA ganó hoy vs. lo que le falta.

---

## FEATURE: Guía "Cómo mantenerte/llegar al Top 1"

### Server Action nueva (en `league-actions.ts`, junto a `getLeagueStandings`)

```typescript
interface TopActionItem {
  type: 'workout' | 'macros' | 'water' | 'streak_bonus';
  label: string;       // "Completa tu entrenamiento de hoy"
  xpAmount: number;
}

interface TopGuidance {
  myRank: number;              // posición actual en la liga (1 = primer lugar)
  myWeeklyXp: number;
  leaderName: string | null;   // null si ya soy el líder
  xpToTakeLead: number;        // 0 si ya soy #1
  marginOverSecond: number | null; // solo si soy #1: ventaja sobre el 2º lugar
  pendingToday: TopActionItem[]; // tipos de XP que TODAVÍA no gané hoy
}

export async function getTopGuidance(): Promise<TopGuidance> { ... }
```

Lógica:
1. Llama a `getLeagueStandings()` (o la query equivalente) para obtener el ranking completo de la semana actual
2. Encuentra mi posición (`myRank`) y mi XP (`myWeeklyXp`)
3. Si `myRank === 1`: `xpToTakeLead = 0`, `leaderName = null`, `marginOverSecond = myWeeklyXp - xpDelSegundoLugar` (o `null` si estoy solo en la liga)
4. Si `myRank > 1`: `leaderName` = nombre del que está en 1er lugar, `xpToTakeLead = xpDelLíder - myWeeklyXp + 1`
5. Consulta `weekly_xp_events` filtrando `user_id = yo AND event_date = hoy` para saber qué `xp_type` ya gané hoy
6. `pendingToday` = los tipos de `XP_RULES` que NO aparecen en esa consulta de hoy, con su `label` legible:
   - `workout` → "Completa tu entrenamiento de hoy"
   - `macros` → "Cierra tus comidas sin pasarte de tus macros"
   - `water` → "Cumple tu meta de agua (2 L)"
   - `streak_bonus` → "Mantén tu racha activa" (menciónalo pero indica que es automático, no una acción directa)

### UI — banner dentro de `LeagueStandings.tsx`, arriba de la tabla

Dos variantes según `myRank`:

**Si ya voy en 1er lugar:**
```
🏆 Vas liderando tu Liga
Ventaja de {marginOverSecond} XP sobre el 2º lugar.

Para mantenerte arriba hoy:
  ○ Completa tu entrenamiento de hoy   +50 XP
  ○ Cumple tu meta de agua (2 L)        +20 XP
  ○ Cierra tus comidas sin pasarte      +30 XP
```
Fondo `bg-lime-400/10`, borde `border-lime-400/40`, ícono de trofeo (`lucide-react` `Trophy`).

**Si NO voy en 1er lugar:**
```
Te faltan {xpToTakeLead} XP para alcanzar a {leaderName}

Consíguelos hoy:
  ○ Completa tu entrenamiento de hoy   +50 XP
  ○ Cumple tu meta de agua (2 L)        +20 XP
  ○ Cierra tus comidas sin pasarte      +30 XP
```
Fondo `bg-cyan-500/10`, borde `border-cyan-500/40`, ícono `TrendingUp` de lucide-react.

En ambos casos, cada ítem de `pendingToday` se marca visualmente distinto a los que ya se ganaron hoy (los ya ganados no se listan como pendientes, o se muestran tachados/en verde con un check si prefieres mostrar la lista completa — usa la opción de solo mostrar pendientes, es más simple y directo).

Si `pendingToday` está vacío (ya ganaste todo el XP posible hoy): muestra en su lugar "Ya hiciste todo lo posible por hoy 💪 — vuelve mañana a sumar más" en vez del checklist.

Si el usuario no tiene amigos agregados (liga de una sola persona): no muestres este banner — no aplica competir contigo mismo.

---

## Checklist de verificación
- [ ] El mensaje cambia correctamente entre "voy liderando" y "me falta para alcanzar al líder"
- [ ] `pendingToday` refleja con precisión lo que ya se ganó hoy (no repite ítems ya conseguidos)
- [ ] No se muestra nada si el usuario no tiene amigos en su liga
- [ ] Los números de XP coinciden exactamente con `XP_RULES` de `league.ts` (no los repitas hardcodeados en el componente, impórtalos)
- [ ] `npm run build` sin errores de TypeScript
- [ ] No rompe la tabla de clasificación ya existente de la Fase 4B
