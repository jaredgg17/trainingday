import { describe, it, expect } from 'vitest';
import {
  clampHydration,
  getSettings,
  updateSettings,
  DEFAULT_SETTINGS,
  HYDRATION_MIN,
  HYDRATION_MAX,
} from '@/lib/settings';

describe('clampHydration', () => {
  it('acota al mínimo y al máximo', () => {
    expect(clampHydration(0)).toBe(HYDRATION_MIN);
    expect(clampHydration(99)).toBe(HYDRATION_MAX);
  });
  it('redondea al step de 0.25', () => {
    expect(clampHydration(2.3)).toBe(2.25);
    expect(clampHydration(2.4)).toBe(2.5);
  });
});

describe('store de settings (en memoria)', () => {
  it('parte de los valores por defecto', () => {
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });
  it('updateSettings aplica parches y acota la hidratación', () => {
    updateSettings({ soundEnabled: false });
    expect(getSettings().soundEnabled).toBe(false);

    updateSettings({ hydrationTarget: 99 });
    expect(getSettings().hydrationTarget).toBe(HYDRATION_MAX);
  });
});
