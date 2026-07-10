import { describe, it, expect } from 'vitest';
import { scaleNutrients, sumMacros, ringState } from '@/lib/food';
import type { MealItem } from '@/types/dashboard';

const per100g = { calories: 100, protein_g: 10, carbs_g: 20, fat_g: 5 };

describe('scaleNutrients', () => {
  it('escala los nutrientes a la cantidad consumida', () => {
    expect(scaleNutrients(per100g, 50)).toEqual({
      calories: 50,
      protein_g: 5,
      carbs_g: 10,
      fat_g: 2.5,
    });
  });
  it('duplica con 200 g', () => {
    expect(scaleNutrients(per100g, 200)).toEqual({
      calories: 200,
      protein_g: 20,
      carbs_g: 40,
      fat_g: 10,
    });
  });
  it('devuelve cero con cantidad 0', () => {
    expect(scaleNutrients(per100g, 0)).toEqual({
      calories: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    });
  });
  it('trata cantidades negativas como 0', () => {
    expect(scaleNutrients(per100g, -10)).toEqual({
      calories: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    });
  });
  it('redondea a 2 decimales', () => {
    expect(scaleNutrients({ calories: 33, protein_g: 0, carbs_g: 0, fat_g: 0 }, 33)).toEqual({
      calories: 10.89,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    });
  });
});

describe('sumMacros', () => {
  const meal: MealItem = { name: 'Pollo', calories: 600, protein_g: 40, carbs_g: 70, fat_g: 15, ingredients: [] };

  it('suma aperitivos y comidas completadas', () => {
    const logs = [
      { calories: 50, protein_g: 5, carbs_g: 10, fat_g: 2.5 },
      { calories: 200, protein_g: 12, carbs_g: 25, fat_g: 5 },
    ];
    expect(sumMacros(logs, [meal])).toEqual({
      calories: 850,
      protein_g: 57,
      carbs_g: 105,
      fat_g: 22.5,
    });
  });
  it('devuelve cero sin elementos', () => {
    expect(sumMacros([], [])).toEqual({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  });
  it('suma solo aperitivos cuando no hay comidas completadas', () => {
    expect(sumMacros([{ calories: 100, protein_g: 10, carbs_g: 20, fat_g: 5 }], [])).toEqual({
      calories: 100,
      protein_g: 10,
      carbs_g: 20,
      fat_g: 5,
    });
  });
});

describe('ringState', () => {
  it("es 'ok' por debajo del 85%", () => {
    expect(ringState(80, 100)).toBe('ok');
    expect(ringState(0, 100)).toBe('ok');
  });
  it("es 'near' entre 85% y 100% inclusive", () => {
    expect(ringState(85, 100)).toBe('near');
    expect(ringState(90, 100)).toBe('near');
    expect(ringState(100, 100)).toBe('near');
  });
  it("es 'over' por encima del 100%", () => {
    expect(ringState(101, 100)).toBe('over');
    expect(ringState(150, 100)).toBe('over');
  });
  it('maneja objetivo 0', () => {
    expect(ringState(0, 0)).toBe('ok');
    expect(ringState(5, 0)).toBe('over');
  });
  it('maneja objetivo negativo como sin objetivo válido', () => {
    expect(ringState(0, -10)).toBe('ok');
    expect(ringState(3, -10)).toBe('over');
  });
});
