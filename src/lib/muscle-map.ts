// Mapea el campo WorkoutDay.focus a IDs de músculo en el SVG del mapa de calor.
// Las claves están normalizadas a minúsculas; getMusclesForFocus hace búsqueda
// exacta y, si falla, parcial.
export const FOCUS_TO_MUSCLES: Record<string, string[]> = {
  // Pecho
  'pecho': ['chest-left', 'chest-right'],
  'pecho y tríceps': ['chest-left', 'chest-right', 'tricep-left', 'tricep-right'],
  'pecho y hombros': ['chest-left', 'chest-right', 'shoulder-left', 'shoulder-right'],

  // Espalda
  'espalda': ['back-upper-left', 'back-upper-right', 'back-lower-left', 'back-lower-right'],
  'espalda y bíceps': ['back-upper-left', 'back-upper-right', 'bicep-left', 'bicep-right'],
  'espalda y trapecios': ['back-upper-left', 'back-upper-right', 'trap-left', 'trap-right'],

  // Piernas
  'piernas': ['quad-left', 'quad-right', 'hamstring-left', 'hamstring-right', 'glute-left', 'glute-right'],
  'piernas y glúteos': ['quad-left', 'quad-right', 'hamstring-left', 'hamstring-right', 'glute-left', 'glute-right'],
  'cuádriceps': ['quad-left', 'quad-right'],
  'isquiotibiales': ['hamstring-left', 'hamstring-right'],

  // Hombros y brazos
  'hombros': ['shoulder-left', 'shoulder-right', 'trap-left', 'trap-right'],
  'brazos': ['bicep-left', 'bicep-right', 'tricep-left', 'tricep-right'],
  'bíceps': ['bicep-left', 'bicep-right'],
  'tríceps': ['tricep-left', 'tricep-right'],

  // Core
  'core': ['abs', 'oblique-left', 'oblique-right'],
  'abdomen': ['abs', 'oblique-left', 'oblique-right'],

  // Cardio / Full body
  'cardio': ['quad-left', 'quad-right', 'chest-left', 'chest-right', 'abs'],
  'full body': ['chest-left', 'chest-right', 'back-upper-left', 'back-upper-right', 'quad-left', 'quad-right', 'abs'],
  'cuerpo completo': ['chest-left', 'chest-right', 'back-upper-left', 'back-upper-right', 'quad-left', 'quad-right', 'abs'],

  // Descanso
  'descanso': [],
};

/** minúsculas, sin acentos y sin espacios sobrantes (para comparar focus/claves). */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, ''); // elimina marcas diacríticas combinantes
}

export function getMusclesForFocus(focus: string): string[] {
  const key = normalize(focus);
  if (!key) return [];

  // 1) Coincidencia exacta (ignorando acentos/mayúsculas).
  for (const [k, muscles] of Object.entries(FOCUS_TO_MUSCLES)) {
    if (normalize(k) === key) return muscles;
  }

  // 2) Coincidencia compuesta: acumula los músculos de TODAS las claves
  //    contenidas en el focus (p. ej. "pecho y triceps" → 'pecho' + 'tríceps').
  const muscles = new Set<string>();
  for (const [k, list] of Object.entries(FOCUS_TO_MUSCLES)) {
    if (k === 'descanso') continue; // clave vacía: nunca coincide por inclusión
    const nk = normalize(k);
    if (nk && key.includes(nk)) list.forEach((m) => muscles.add(m));
  }

  return [...muscles];
}
