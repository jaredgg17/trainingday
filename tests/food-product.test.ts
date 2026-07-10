import { describe, it, expect } from 'vitest';
import { createFoodProductSchema } from '@/lib/validation';

const ok = {
  barcode: '7501055300013',
  name: 'Galletas de avena',
  per100g: { calories: 450, protein_g: 6, carbs_g: 60, fat_g: 20 },
};

describe('createFoodProductSchema', () => {
  it('acepta un producto válido y aplica brand vacío por defecto', () => {
    const res = createFoodProductSchema.safeParse(ok);
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.brand).toBe('');
  });

  it('acepta marca y tamaño de porción opcionales', () => {
    const res = createFoodProductSchema.safeParse({ ...ok, brand: '  Marca  ', servingSizeG: 30 });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.brand).toBe('Marca');
      expect(res.data.servingSizeG).toBe(30);
    }
  });

  it('sanea el nombre (quita caracteres de control y recorta)', () => {
    const res = createFoodProductSchema.safeParse({
      ...ok,
      name: '  Pan' + String.fromCharCode(0) + 'que  ',
    });
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.name).toBe('Panque');
  });

  it('rechaza código de barras inválido', () => {
    expect(createFoodProductSchema.safeParse({ ...ok, barcode: '123' }).success).toBe(false);
    expect(createFoodProductSchema.safeParse({ ...ok, barcode: 'abcd1234' }).success).toBe(false);
  });

  it('rechaza nombre vacío', () => {
    expect(createFoodProductSchema.safeParse({ ...ok, name: '   ' }).success).toBe(false);
  });

  it('rechaza nutrientes negativos', () => {
    expect(
      createFoodProductSchema.safeParse({ ...ok, per100g: { ...ok.per100g, calories: -1 } }).success
    ).toBe(false);
  });

  it('rechaza macros por encima de 100 g/100 g', () => {
    expect(
      createFoodProductSchema.safeParse({ ...ok, per100g: { ...ok.per100g, protein_g: 150 } }).success
    ).toBe(false);
  });

  it('rechaza tamaño de porción fuera de rango', () => {
    expect(createFoodProductSchema.safeParse({ ...ok, servingSizeG: 6000 }).success).toBe(false);
    expect(createFoodProductSchema.safeParse({ ...ok, servingSizeG: -5 }).success).toBe(false);
  });
});
