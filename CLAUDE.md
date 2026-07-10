@AGENTS.md

# TRAINING DAY — Memoria del Proyecto

## Qué es
PWA de fitness y nutrición personalizada. Genera planes de entrenamiento y dieta con IA (Groq). El usuario hace onboarding, la IA genera su rutina semanal + plan de comidas, y el dashboard muestra el día actual con seguimiento de entrenamientos, agua y comidas.

## Stack
- **Next.js 16** (App Router, Server Actions, RSC)
- **PostgreSQL** vía `pg` Pool — queries raw, sin ORM. Pool en `src/lib/db.ts`
- **Groq SDK** — modelo `llama-3.3-70b-versatile` para generación de planes
- **NextAuth v5** — Google + credenciales
- **TailwindCSS v4**
- **Framer Motion 12**
- **canvas-confetti** (instalado)
- **lucide-react** para iconos

## Arquitectura clave
| Archivo | Rol |
|---|---|
| `src/app/dashboard/page.tsx` | RSC principal, carga datos y pasa props |
| `src/app/dashboard/actions.ts` | Server Actions (`'use server'`) |
| `src/components/dashboard/WorkoutCard.tsx` | Componente de rutina del día |
| `src/components/dashboard/DashboardTabs.tsx` | Shell de tabs |
| `src/types/dashboard.ts` | Tipos TypeScript del dominio |
| `src/types/index.ts` | Tipos de perfil de usuario |
| `src/lib/db.ts` | Pool de PostgreSQL y helper `withTransaction` |
| `src/app/api/onboarding/route.ts` | Genera plan inicial con Groq |
| `src/app/api/recalculate/route.ts` | Recalcula plan |
| `src/app/api/swap-meal/route.ts` | Intercambia comida |
| `src/app/api/chat/route.ts` | Chat con IA |

## Paleta de colores (dark mode siempre)
- Fondo: `slate-950`
- Cards: `slate-900`
- Inputs: `slate-800`
- Acento principal: `lime-400`
- Acento secundario: `cyan-500`

## Reglas del codebase
1. Server Actions siempre llaman `getAuthenticatedUserId()` primero
2. Al final de cada SA que muta: `revalidatePath('/dashboard')`
3. Componentes client: `'use client'`; data fetching solo en RSC o SA
4. No instalar librerías no listadas en `package.json` sin avisar
5. Leer `node_modules/next/dist/docs/` antes de escribir código Next.js

## BD — Tablas principales
- `users` — perfil del usuario
- `training_plans` / `diet_plans` — planes activos (solo 1 activo a la vez)
- `daily_logs` — log diario: `workout_completed`, `meals_completed`, `water_glasses`, `completed_exercises JSONB`
- `exercise_weight_logs` — historial de pesos por ejercicio (Fase 2)
- `weekly_contracts` — contratos semanales de objetivo (Fase 2)
- `user_badges` — insignias ganadas (Fase 2)

## Fases de desarrollo
- **Fase 1** ✅ (en progreso): Modo Enfoque (timer workout overlay) + Mapa Calor Muscular
- **Fase 2** 📋: Progresión de Cargas + Contrato Semanal
- **Fase 3** 📋: Compartir Logros (html-to-image + Web Share API)
- **Auditoría** 📋: Seguridad, robustez, rate limiting, validación Zod, transacciones BD

## Reglas de negocio IA — ESTRICTAS

### Día de descanso en nuevos usuarios
**NUNCA** asignar día de descanso en el Día 1 del plan cuando el usuario es nuevo (recién creó su cuenta).
- Si el usuario es nuevo (`isNewUser === true` o `createdAt === today`), el día 1 SIEMPRE debe tener ejercicios.
- Si el algoritmo de la IA genera descanso en día 1 → reemplazar automáticamente con sesión apropiada al perfil del usuario.
- Los días de descanso existen en el plan pero NUNCA en posición día 1 para nuevos usuarios.
- Aplicar esta validación antes de guardar o mostrar el plan.

## Prompts Claude Code existentes
- `PROMPT_CLAUDE_CODE_MEJORAS.md` — Fases 1, 2, 3 (features de producto)
- `PROMPT_CLAUDE_CODE_AUDITORIA.md` — Seguridad y robustez
- `PROMPT_CLAUDE_CODE_APERITIVOS.md` — Mejoras adicionales
