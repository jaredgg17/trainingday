/**
 * Construye una URL de búsqueda en Google para ver cómo se ejecuta un ejercicio.
 * Se reutiliza en la checklist de `WorkoutCard` y en el título de `WorkoutFocusMode`.
 */
export function buildGoogleSearchUrl(exerciseName: string): string {
  const query = encodeURIComponent(`como hacer ejercicio ${exerciseName} ejecucion video`);
  return `https://www.google.com/search?q=${query}`;
}
