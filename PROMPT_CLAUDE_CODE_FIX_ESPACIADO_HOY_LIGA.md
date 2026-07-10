# Training Day — Fix chico: separar Hoy y Liga en la barra móvil
> Entrega este archivo a Claude Code. Ajuste mínimo sobre el fix anterior (`PROMPT_CLAUDE_CODE_FIX_CENTRADO_BOTON_MAS.md`), mismo bloque en `src/components/dashboard/DashboardTabs.tsx` (el `<nav>` móvil, dentro del `div` con `justify-between`).

## El problema

El botón "Más" ya quedó perfectamente centrado. Pero el grupo izquierdo (`<div className="flex items-stretch gap-2">` con Hoy y Liga) solo ocupa el ancho de su propio contenido — no reparte el espacio disponible — así que Hoy y Liga quedan pegados entre sí contra el borde izquierdo, con un `gap-2` (8px) demasiado chico.

## El fix

Haz que los dos grupos laterales (izquierdo y derecho) sean `flex-1` para que cada uno reclame la mitad del espacio disponible (el botón "Más" sigue sin afectarse, sigue `absolute`). Dentro del grupo izquierdo, alinea a la izquierda con más separación entre Hoy y Liga; dentro del derecho, alinea a la derecha:

```tsx
<div className="relative mx-auto flex max-w-md items-stretch justify-between px-4 pt-1.5">
  {/* Grupo izquierdo: Hoy + Liga — ahora flex-1 para no quedar pegados al borde */}
  <div className="flex flex-1 items-stretch justify-start gap-8">
    {PRIMARY_TABS.slice(0, 1).map(renderTabButton) /* Hoy */}
    {PRIMARY_TABS.slice(1).map(renderTabButton) /* Liga */}
  </div>

  {/* Botón central "Más" — sin cambios, sigue absolute centrado */}
  <button /* ...igual que en el fix anterior... */>
    {/* ...sin cambios... */}
  </button>

  {/* Grupo derecho: Aperitivos — flex-1 y alineado al borde derecho */}
  <div className="flex flex-1 items-stretch justify-end">
    <Link href="/dashboard/aperitivos" className="relative flex flex-col items-center justify-center gap-1 rounded-2xl px-4 py-2 select-none touch-manipulation">
      <span className="relative z-10 flex flex-col items-center gap-1">
        <Apple size={21} aria-hidden="true" className="text-lime-400" />
        <span className="text-[10px] font-bold tracking-wide text-lime-400">Aperitivos</span>
      </span>
    </Link>
  </div>
</div>
```

Cambios exactos respecto al fix anterior:
- Grupo izquierdo: `gap-2` → `gap-8`, agrega `flex-1` y `justify-start`
- Grupo derecho: agrega `flex-1` y `justify-end`
- El botón "Más" (`absolute left-1/2 -translate-x-1/2`) NO cambia — al usar `justify-start`/`justify-end` en los grupos (no `justify-around` ni `justify-center`), Hoy/Liga se quedan pegados a la izquierda y Aperitivos a la derecha, sin acercarse al botón central y sin riesgo de que se encimen.

Si `gap-8` se ve demasiado o muy poco separado al probarlo, ajústalo (`gap-6` a `gap-12` es el rango razonable) — usa el criterio visual, no hay un valor exacto correcto.

## Checklist
- [ ] Hoy y Liga ya no se ven pegados entre sí, tienen separación cómoda
- [ ] Ninguno de los dos se acerca ni se encima con el botón "Más" central
- [ ] Aperitivos se mantiene pegado al borde derecho, sin descentrarse
- [ ] El botón "Más" sigue perfectamente centrado (no lo afecta este cambio)
- [ ] `npm run build` sin errores
