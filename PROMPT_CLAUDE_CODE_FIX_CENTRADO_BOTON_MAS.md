# Training Day — Fix chico: centrar de verdad el botón "Más" de la barra móvil
> Entrega este archivo a Claude Code. Ajuste de CSS/layout únicamente, en `src/components/dashboard/DashboardTabs.tsx`, dentro del `<nav>` móvil (línea ~487-527, ya implementado en el prompt anterior de la barra inferior).

## El problema (confirmado leyendo el código)

El botón "Más" está dentro del mismo `flex justify-around` que los otros 3 botones (`Hoy`, `Liga`, `Aperitivos`), cada uno con `flex-1` — con 4 elementos de ancho igual, el CENTRO del 3er elemento cae en 5/8 (62.5%) del ancho de la barra, no en el 50%. Por eso se ve corrido hacia la derecha, más cerca de Aperitivos que de Liga.

## El fix

Saca el botón "Más" del flujo `flex-1` y céntralo de forma absoluta respecto a TODA la barra (`left-1/2 -translate-x-1/2`), independiente de cuántos botones haya a cada lado. Agrupa Hoy+Liga a la izquierda y Aperitivos a la derecha con `justify-between` en el contenedor.

Reemplaza el bloque completo (línea ~487-527):

```tsx
<div className="relative mx-auto flex max-w-md items-stretch justify-between px-6 pt-1.5">
  {/* Grupo izquierdo: Hoy + Liga */}
  <div className="flex items-stretch gap-2">
    {PRIMARY_TABS.slice(0, 1).map(renderTabButton) /* Hoy */}
    {PRIMARY_TABS.slice(1).map(renderTabButton) /* Liga */}
  </div>

  {/* Botón central "Más" — centrado absoluto respecto a TODA la barra, ya no es flex-1 */}
  <button
    type="button"
    onClick={() => setMoreOpen(true)}
    aria-label="Más opciones"
    aria-haspopup="dialog"
    aria-expanded={moreOpen}
    className="absolute left-1/2 top-0 flex -translate-x-1/2 flex-col items-center justify-center"
  >
    <span
      className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full
        bg-gradient-to-br from-lime-400 to-cyan-500 shadow-lg shadow-lime-400/30
        ring-4 ring-zinc-950 transition-transform active:scale-95"
    >
      <Menu size={22} className="text-black" aria-hidden="true" />
    </span>
    <span
      className={`mt-1 text-[10px] font-bold tracking-wide transition-colors duration-200 ${
        moreActive ? 'text-lime-400' : 'text-slate-500'
      }`}
    >
      Más
    </span>
  </button>

  {/* Grupo derecho: Aperitivos */}
  <div className="flex items-stretch">
    <Link
      href="/dashboard/aperitivos"
      className="relative flex flex-col items-center justify-center gap-1 rounded-2xl px-4 py-2
        select-none touch-manipulation"
    >
      <span className="relative z-10 flex flex-col items-center gap-1">
        <Apple size={21} aria-hidden="true" className="text-lime-400" />
        <span className="text-[10px] font-bold tracking-wide text-lime-400">Aperitivos</span>
      </span>
    </Link>
  </div>
</div>
```

Notas:
- El contenedor pasa de `justify-around` a `justify-between` y gana `relative` (necesario para que el `absolute` del botón central se ancle a este contenedor y no a uno más grande).
- `renderTabButton` (los botones de Hoy/Liga) no necesita cambios internos — solo revisa que ya no dependan de `flex-1` para verse bien ahora que están agrupados en un `div` chico en vez de ocupar todo el ancho disponible; si se ven muy juntos o muy separados, ajusta el `gap-2` del grupo izquierdo a tu gusto (`gap-4`, `gap-6`, etc.) probando en un celular real o el inspector móvil.
- Si el botón de Aperitivos se ve descentrado dentro de su propio grupo derecho (que ahora es más angosto que antes), ajusta su `px-4` según se vea mejor.

## Checklist
- [ ] El botón "Más" queda visualmente a la mitad exacta del ancho de la barra, sin importar el ancho de pantalla
- [ ] Hoy y Liga se ven agrupados y con espacio cómodo entre sí a la izquierda
- [ ] Aperitivos se ve bien posicionado a la derecha, ni pegado al borde ni descentrado
- [ ] El resto del comportamiento (abrir la hoja "Más", estado activo, etc.) sigue funcionando igual
- [ ] `npm run build` sin errores
