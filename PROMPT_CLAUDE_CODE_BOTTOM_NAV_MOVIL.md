# Training Day — Prompt: Simplificar la barra inferior móvil (botón "Más" central)
> Entrega este archivo a Claude Code. Es un cambio de UI/navegación aislado — no toca lógica de negocio ni base de datos. Solo afecta la barra de navegación en móvil (`md:hidden`); la barra de escritorio (`hidden md:block`) se queda exactamente igual.

---

## CONTEXTO

Next.js 16, TypeScript, Framer Motion 12 (ya instalado), TailwindCSS v4, lucide-react. Dark mode: `slate-950`/`zinc-950` fondo, `lime-400` acento principal.

## El problema

La barra inferior móvil en `src/components/dashboard/DashboardTabs.tsx` (líneas ~419-483) renderiza los 6 `TABS` (`today, league, week, progress, history, settings`, definidos línea ~126-134) MÁS un link aparte a Aperitivos — 7 botones apretados en una sola fila. Se decidió: **Hoy, Liga y Aperitivos se quedan siempre visibles** (uso frecuente); **Mi Semana, Progreso, Historial y Ajustes** se agrupan detrás de un botón central "Más" elevado (estilo Instagram/TikTok), que abre una hoja (bottom sheet) para elegir cuál de esas 4 secciones abrir.

---

## FEATURE 1: Agrupar los tabs en primarios vs secundarios

En `src/components/dashboard/DashboardTabs.tsx`, junto a la definición actual de `TABS` (línea ~128-135), divide el arreglo en dos (conserva `TABS` tal cual si algo más lo usa — revisa antes de borrarlo; si solo lo usa la barra de escritorio y la móvil, puedes reemplazarlo por estos dos):

```typescript
const PRIMARY_TABS: { id: Tab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { id: 'today',  label: 'Hoy',  Icon: CalendarDays },
  { id: 'league', label: 'Liga', Icon: Users        },
];

const MORE_TABS: { id: Tab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { id: 'week',    label: 'Mi Semana', Icon: LayoutGrid },
  { id: 'progress',label: 'Progreso',  Icon: BarChart2  },
  { id: 'history', label: 'Historial', Icon: History    },
  { id: 'settings',label: 'Ajustes',   Icon: Settings   },
];
```
La barra de ESCRITORIO (línea ~255-297, `hidden md:block`) sigue usando el arreglo completo (`[...PRIMARY_TABS, ...MORE_TABS]`) — ahí no hay problema de espacio, no cambies su comportamiento ni su orden actual.

---

## FEATURE 2: Nuevo componente `MoreSheet.tsx` (bottom sheet)

Crea `src/components/dashboard/MoreSheet.tsx` (`'use client'`):

```typescript
interface MoreSheetProps {
  open: boolean;
  onClose: () => void;
  tabs: { id: Tab; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }[];
  activeTab: Tab;
  onSelect: (id: Tab) => void;
}
```

- Reutiliza `useDialog` (`src/hooks/useDialog.ts`) para Escape/foco, igual que otros modales del proyecto
- Backdrop `fixed inset-0 z-50 bg-slate-950/70`, cierra al tocar fuera
- Panel que se desliza desde abajo con Framer Motion (`initial={{ y: '100%' }}`, `animate={{ y: 0 }}`, `exit={{ y: '100%' }}`, `transition={{ type: 'spring', damping: 30, stiffness: 300 }}`), `fixed inset-x-0 bottom-0 rounded-t-3xl bg-zinc-950 border-t border-zinc-800/60 pb-[env(safe-area-inset-bottom)] p-4`
- Barra pequeña horizontal arriba del panel (indicador visual de "arrastrable", solo decorativo, `mx-auto h-1 w-10 rounded-full bg-zinc-700 mb-3`)
- Lista los `tabs` recibidos como botones grandes (ícono + label), resaltando el que sea `activeTab`; al tocar uno, llama `onSelect(id)` y `onClose()`

---

## FEATURE 3: Botón central elevado "Más" en la barra móvil

Reestructura el `<div className="mx-auto flex max-w-md items-stretch justify-around px-2 pt-1.5">` (línea ~425) para que en vez de iterar `TABS` completo, sea:

```tsx
<div className="mx-auto flex max-w-md items-stretch justify-around px-2 pt-1.5">
  {PRIMARY_TABS.slice(0, 1).map(renderTabButton /* Hoy */)}
  {PRIMARY_TABS.slice(1).map(renderTabButton /* Liga */)}

  {/* Botón central "Más" — elevado, circular, estilo FAB */}
  <button
    type="button"
    onClick={() => setMoreOpen(true)}
    aria-label="Más opciones"
    className="relative flex flex-1 flex-col items-center justify-center"
  >
    <span
      className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full
        bg-gradient-to-br from-lime-400 to-cyan-500 shadow-lg shadow-lime-400/30
        ring-4 ring-zinc-950 transition-transform active:scale-95"
    >
      <Menu size={22} className="text-black" aria-hidden="true" />
    </span>
    <span className="mt-1 text-[10px] font-bold tracking-wide text-slate-500">Más</span>
  </button>

  {/* Aperitivos — se queda igual que hoy, ruta propia */}
  <Link href="/dashboard/aperitivos" className="...">
    {/* sin cambios respecto al código actual */}
  </Link>
</div>
```
(Importa `Menu` de `lucide-react`. Extrae el JSX de cada botón de tab normal — el que ya existe en el `.map` actual, líneas ~429-468 — a una función `renderTabButton` o componente pequeño reutilizable, para no duplicar ese bloque entre `PRIMARY_TABS` y dentro de `MoreSheet` si decides reutilizar el mismo estilo visual ahí también.)

Agrega el estado:
```typescript
const [moreOpen, setMoreOpen] = useState(false);
```

Al final del JSX de `DashboardTabs`, renderiza:
```tsx
<MoreSheet
  open={moreOpen}
  onClose={() => setMoreOpen(false)}
  tabs={MORE_TABS}
  activeTab={activeTab}
  onSelect={setActiveTab}
/>
```

---

## FEATURE 4: Conserva el puntito rojo de solicitudes de amistad pendientes

`hasPendingRequests` (línea ~452-458 actual) sigue mostrándose exactamente igual, sobre el ícono de Liga en `PRIMARY_TABS` — Liga se queda siempre visible, así que no hace falta mover ni duplicar ese indicador en el botón "Más". No cambies esa lógica.

---

## Checklist de verificación
- [ ] En móvil, la barra inferior muestra 4 elementos: Hoy, Liga, botón central "Más" elevado, Aperitivos
- [ ] El botón "Más" abre una hoja deslizable desde abajo con Mi Semana, Progreso, Historial y Ajustes
- [ ] Seleccionar una opción de la hoja cambia de tab y cierra la hoja
- [ ] El puntito rojo de solicitudes de amistad pendientes sigue apareciendo sobre el ícono de Liga
- [ ] La barra de navegación de ESCRITORIO no cambió — sigue mostrando las 6 secciones + Aperitivos en una fila
- [ ] La hoja se puede cerrar con Escape, tocando fuera, o seleccionando una opción
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente se rompe
