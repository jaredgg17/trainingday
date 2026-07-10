import { describe, it, expect } from 'vitest';
import { getMusclesForFocus } from '@/lib/muscle-map';

describe('getMusclesForFocus', () => {
  it('coincidencia exacta con acentos', () => {
    expect(getMusclesForFocus('pecho y tríceps').sort()).toEqual(
      ['chest-left', 'chest-right', 'tricep-left', 'tricep-right'].sort(),
    );
  });

  it('ignora acentos faltantes ("Pecho y Triceps") y marca también tríceps', () => {
    const m = getMusclesForFocus('Pecho y Triceps');
    expect(m).toContain('chest-left');
    expect(m).toContain('tricep-left');
    expect(m).toContain('tricep-right');
  });

  it('ignora mayúsculas y espacios', () => {
    expect(getMusclesForFocus('  PECHO  ').sort()).toEqual(['chest-left', 'chest-right'].sort());
  });

  it('focus compuesto no listado se descompone ("espalda y bíceps")', () => {
    const m = getMusclesForFocus('espalda y bíceps');
    expect(m).toContain('bicep-left');
    expect(m).toContain('back-upper-left');
  });

  it('un solo músculo', () => {
    expect(getMusclesForFocus('Tríceps').sort()).toEqual(['tricep-left', 'tricep-right'].sort());
  });

  it('descanso no marca músculos', () => {
    expect(getMusclesForFocus('Descanso')).toEqual([]);
  });

  it('focus desconocido devuelve vacío', () => {
    expect(getMusclesForFocus('zumba espacial')).toEqual([]);
  });
});
