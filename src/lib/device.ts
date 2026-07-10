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
  const coarsePointer =
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  return uaMobile || Boolean(coarsePointer);
}
