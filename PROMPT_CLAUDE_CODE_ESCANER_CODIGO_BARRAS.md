# Training Day — Prompt: Escáner de Código de Barras con Cámara (Aperitivos)
> Entrega este archivo a Claude Code. Es una mejora aislada a la sección de Aperitivos — no depende de la Liga ni de otras fases.

---

## CONTEXTO

Next.js 16 (App Router), TypeScript, TailwindCSS v4, lucide-react. Dark mode: `slate-950` fondo, `slate-900` cards, `cyan-500` acento de esta sección (Aperitivos usa cyan como color principal).

### ⚠️ Librería nueva a instalar (ya aprobada por el usuario)
```
npm install html5-qrcode
```
Se eligió por encima de la API nativa `BarcodeDetector` porque esa API no funciona en iPhone/Safari (solo Chrome/Android) — `html5-qrcode` funciona en ambos.

---

## El problema

`src/components/dashboard/FoodScanner.tsx` tiene un comentario literal que dice `{/* Entrada manual del código de barras (Fase 1: sin cámara) */}` (línea ~102) — o sea que esto ya estaba planeado. Ahora mismo el usuario solo puede escribir el código de barras a mano. Vamos a agregar la opción de escanearlo con la cámara del celular, sin quitar la entrada manual (sigue funcionando igual para desktop o si la cámara falla).

---

## FEATURE 1: Arreglar el Permissions-Policy que bloquea la cámara

En `next.config.ts`, el header `Permissions-Policy` actual bloquea explícitamente la cámara:
```
'camera=(), microphone=(), geolocation=(), interest-cohort=(), browsing-topics=()'
```
Cámbialo para permitir cámara en el propio origen (deja todo lo demás igual, microphone/geolocation siguen bloqueados — no se necesitan):
```
'camera=(self), microphone=(), geolocation=(), interest-cohort=(), browsing-topics=()'
```
Sin este cambio, `getUserMedia` fallará siempre sin importar lo demás.

---

## FEATURE 2: Detección de dispositivo móvil

Crea `src/lib/device.ts`:
```typescript
/**
 * Heurística de "es un teléfono": user agent + tipo de puntero. No es 100%
 * infalible (algunas tablets/desktops táctiles pueden colar), pero es
 * suficiente para decidir si mostrar el botón de escaneo con cámara.
 * Debe llamarse solo en cliente (usa `navigator`/`window`).
 */
export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const coarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  return uaMobile || Boolean(coarsePointer);
}
```

En `FoodScanner.tsx`, agrega:
```typescript
const [isMobile, setIsMobile] = useState(false);
useEffect(() => {
  setIsMobile(isMobileDevice()); // se calcula post-mount para evitar mismatch de hidratación
}, []);
```

---

## FEATURE 3: Componente del escáner (`src/components/dashboard/BarcodeScannerModal.tsx`, nuevo, `'use client'`)

```typescript
interface BarcodeScannerModalProps {
  onDetected: (code: string) => void;
  onClose: () => void;
}
```

- Usa la clase `Html5Qrcode` de `html5-qrcode` (no el widget de UI completo — así controlas tú el estilo dark mode)
- Overlay `fixed inset-0 z-50 bg-slate-950/95`, con un `<div id="barcode-reader" />` donde la librería inyecta el `<video>`
- Al montar (`useEffect`): pide la cámara trasera (`facingMode: 'environment'`) y arranca el escaneo, limitando los formatos a los relevantes: `Html5QrcodeSupportedFormats.EAN_13, EAN_8, UPC_A, UPC_E, CODE_128`
- Al detectar un código válido: llama `onDetected(code)`, detiene la cámara (`html5QrCode.stop()`) y limpia recursos
- Maneja el error de permiso denegado con un mensaje claro: "No pudimos acceder a tu cámara. Revisa los permisos del navegador o usa la búsqueda manual." + botón para cerrar
- Botón de cerrar (X) siempre visible arriba, que detiene la cámara antes de desmontar (usa cleanup en `useEffect` — `html5QrCode.stop()` dentro del cleanup, ignorando errores si ya se detuvo)
- Reutiliza `useDialog` (`src/hooks/useDialog.ts`) para Escape/foco, igual que otros modales del proyecto

---

## FEATURE 4: Integración en `FoodScanner.tsx`

1. Extrae la lógica de búsqueda de `handleSearch` a una función reutilizable `runSearch(code: string)` (la misma validación de 8-14 dígitos, el mismo fetch a `/api/food/lookup`, el mismo manejo de `error`/`result`). `handleSearch` (submit del form manual) y el nuevo flujo de cámara la llaman igual.
2. Junto al formulario de entrada manual (línea ~102-130), si `isMobile`, agrega un botón:
   ```tsx
   {isMobile && (
     <button
       type="button"
       onClick={() => setScannerOpen(true)}
       className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 py-2.5 text-sm font-bold text-cyan-400 transition-colors hover:bg-cyan-500/20"
     >
       <Camera size={16} />
       Escanear con cámara
     </button>
   )}
   ```
   (Importa `Camera` de `lucide-react`.)
3. Cuando `scannerOpen`, renderiza `<BarcodeScannerModal onDetected={handleDetected} onClose={() => setScannerOpen(false)} />`
4. `handleDetected(code)`: setea `setBarcode(code)`, cierra el escáner (`setScannerOpen(false)`), y llama `runSearch(code)` inmediatamente — el usuario ve el resultado sin tener que tocar "Buscar" de nuevo, como un escaneo real.

---

## Checklist de verificación
- [ ] El botón "Escanear con cámara" solo aparece en dispositivos móviles (no en desktop)
- [ ] En desktop, la búsqueda manual sigue funcionando exactamente igual que antes
- [ ] Si se niega el permiso de cámara, se muestra un mensaje claro y se puede volver a la búsqueda manual sin errores en consola
- [ ] Al detectar un código, se cierra el escáner y se muestra el resultado del producto automáticamente
- [ ] La cámara se libera correctamente al cerrar el modal (no queda encendida en segundo plano)
- [ ] `npm run build` sin errores de TypeScript
- [ ] Ninguna feature existente de Aperitivos se rompe
