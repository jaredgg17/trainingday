# Training Day — Prompt: Fix bug del límite de mensajes en el Chat del Coach IA
> Entrega este archivo a Claude Code. Es un fix de bug aislado, no depende de ninguna fase de la Liga.

---

## CONTEXTO

Next.js 16 (App Router, Server Actions, Route Handlers), PostgreSQL vía `pg` Pool. Dark mode: `slate-950` fondo, `lime-400` acento.

## El bug

En `src/components/dashboard/ProgressChatbox.tsx` (pestaña Progreso), el límite de 2 mensajes por consulta al Coach IA se guarda SOLO en `useState(0)` del componente (línea ~23, `messageCount`). No se persiste en ningún lado. Al cambiar de pestaña y volver (o simplemente recargar la página), `ProgressChatbox` se vuelve a montar desde cero y el contador reinicia a 0 — el usuario puede volver a mandar 2 mensajes más indefinidamente. Además, `src/app/api/chat/route.ts` no valida ningún límite de mensajes por sí mismo (solo tiene un rate-limit de ráfaga de 15 req/min contra abuso, `RATE_LIMITS.chat` en `src/lib/rate-limit.ts` — eso es un problema distinto, no lo toques). O sea que el límite de "2 consultas" hoy no existe realmente del lado del servidor.

**Decisión ya tomada**: el límite se reinicia una vez por día de calendario (no por sesión de login), para controlar el costo de Groq de forma predecible.

---

## FEATURE 1: Persistir el uso diario en base de datos

### Migración
```sql
-- Cuántas consultas al Coach IA ha usado cada usuario hoy. Se reinicia solo
-- porque se filtra por CURRENT_DATE — no hace falta ningún cron de limpieza.
CREATE TABLE IF NOT EXISTS chat_usage_daily (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  message_count INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, usage_date)
);
```

### Constante compartida
Crea `src/lib/chat-limit.ts`:
```typescript
/** Consultas al Coach IA permitidas por usuario por día de calendario. */
export const CHAT_DAILY_LIMIT = 2;
```
Impórtala tanto en el route handler como en el componente cliente — así nunca se desincroniza el número entre backend y UI.

---

## FEATURE 2: Validar y consumir el límite en `src/app/api/chat/route.ts`

Justo después de obtener `userId` de la sesión (línea ~45), antes de llamar a Groq:

```typescript
import { CHAT_DAILY_LIMIT } from '@/lib/chat-limit';

// ...dentro de POST, después de validar la sesión:
const usageResult = await pool.query<{ message_count: number }>(
  `SELECT message_count FROM chat_usage_daily WHERE user_id = $1 AND usage_date = CURRENT_DATE`,
  [userId]
);
const usedToday = usageResult.rows[0]?.message_count ?? 0;
if (usedToday >= CHAT_DAILY_LIMIT) {
  return NextResponse.json(
    { error: 'Ya usaste tus 2 consultas de progreso de hoy. Vuelve mañana para más.', limitReached: true, usedToday, maxPerDay: CHAT_DAILY_LIMIT },
    { status: 403 }
  );
}
```

Después de obtener `reply` exitosamente de Groq (línea ~100, justo antes del `return NextResponse.json({ reply })` final), incrementa el contador **solo si la llamada a Groq tuvo éxito** (si Groq falla, no se le debe cobrar la consulta al usuario):

```typescript
const updated = await pool.query<{ message_count: number }>(
  `INSERT INTO chat_usage_daily (user_id, usage_date, message_count)
   VALUES ($1, CURRENT_DATE, 1)
   ON CONFLICT (user_id, usage_date) DO UPDATE
     SET message_count = chat_usage_daily.message_count + 1, updated_at = NOW()
   RETURNING message_count`,
  [userId]
);

return NextResponse.json({ reply, usedToday: updated.rows[0].message_count, maxPerDay: CHAT_DAILY_LIMIT });
```

---

## FEATURE 3: Server Action para leer el uso al montar el componente

En `src/app/dashboard/actions.ts`, agrega:
```typescript
export async function getChatUsageToday(): Promise<{ used: number; max: number }> {
  const userId = await getAuthenticatedUserId();
  const { rows } = await pool.query<{ message_count: number }>(
    `SELECT message_count FROM chat_usage_daily WHERE user_id = $1 AND usage_date = CURRENT_DATE`,
    [userId]
  );
  return { used: rows[0]?.message_count ?? 0, max: CHAT_DAILY_LIMIT };
}
```

---

## FEATURE 4: Actualizar `ProgressChatbox.tsx` para reflejar el estado real del servidor

1. Borra la constante local `const MAX_MESSAGES = 2;` (línea ~11) e importa `CHAT_DAILY_LIMIT` de `@/lib/chat-limit` en su lugar (úsalo donde antes se usaba `MAX_MESSAGES`).
2. Al montar el componente, sincroniza `messageCount` con el servidor en vez de asumir 0:
   ```typescript
   useEffect(() => {
     getChatUsageToday().then(({ used }) => setMessageCount(used));
   }, []);
   ```
   (Importa `getChatUsageToday` de `@/app/dashboard/actions`.)
3. En `handleSend`, después de recibir la respuesta de `/api/chat`, usa el conteo que regresa el servidor en vez de incrementar a ciegas en el cliente:
   ```typescript
   const data = (await res.json()) as { reply?: string; error?: string; usedToday?: number; limitReached?: boolean };
   if (res.status === 403 && data.limitReached) {
     setMessageCount(CHAT_DAILY_LIMIT);
     setMessages((prev) => [...prev, { role: 'assistant', content: data.error ?? 'Límite alcanzado.' }]);
     return;
   }
   const reply = data.reply ?? data.error ?? 'Sin respuesta del coach.';
   setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
   if (typeof data.usedToday === 'number') setMessageCount(data.usedToday);
   ```
   Elimina el `setMessageCount((c) => c + 1)` optimista que hoy está justo después de mandar el mensaje del usuario (línea ~39) — ya no hace falta, el conteo real viene del servidor en la respuesta.
4. Actualiza el texto del límite alcanzado (línea ~171) de "por sesión" a "por día":
   ```
   Has alcanzado el límite de {CHAT_DAILY_LIMIT} consultas de progreso por día. Vuelve mañana para más.
   ```
5. Los puntos indicadores del contador (líneas ~92-98, `[0, 1].map(...)`) deben generarse dinámicamente a partir de `CHAT_DAILY_LIMIT` en vez de un array fijo `[0, 1]`, para que si el número cambia en el futuro no haya que tocar el JSX: `Array.from({ length: CHAT_DAILY_LIMIT }, (_, i) => i).map(...)`.

---

## Checklist de verificación
- [ ] Cambiar de pestaña y volver a Progreso YA NO reinicia el contador de mensajes
- [ ] Recargar la página tampoco lo reinicia — el conteo persiste durante todo el día
- [ ] El límite se reinicia correctamente al día siguiente (cambia `CURRENT_DATE` de forma natural)
- [ ] Si Groq falla (error de API), NO se descuenta una consulta del límite diario
- [ ] Llamar `/api/chat` directamente (sin pasar por la UI) también respeta el límite — no es solo un candado visual
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente del chat se rompe (historial, mensaje de bienvenida, manejo de errores de Groq)
