import { describe, it, expect } from 'vitest';
import { earnedMacroXp, XP_RULES } from '@/lib/league';
import type { MacroTotals } from '@/types/dashboard';

// Objetivo diario de referencia (MEALS_DAY_THRESHOLD = 4 comidas).
const target: MacroTotals = { calories: 2000, protein_g: 150, carbs_g: 200, fat_g: 60 };

describe('earnedMacroXp', () => {
  it('otorga XP: 4 comidas y ningún macro por encima del objetivo', () => {
    const consumed: MacroTotals = { calories: 1500, protein_g: 120, carbs_g: 150, fat_g: 45 };
    expect(earnedMacroXp(consumed, target, 4)).toBe(true);
  });

  it('no otorga XP si no se completaron las comidas del día', () => {
    const consumed: MacroTotals = { calories: 1500, protein_g: 120, carbs_g: 150, fat_g: 45 };
    expect(earnedMacroXp(consumed, target, 3)).toBe(false);
  });

  it('no otorga XP si algún macro termina en over (> 100%)', () => {
    const consumed: MacroTotals = { calories: 2100, protein_g: 151, carbs_g: 150, fat_g: 45 };
    expect(earnedMacroXp(consumed, target, 4)).toBe(false);
  });

  it('consumir justo el objetivo (ratio = 1) cuenta como near, no over → sí otorga', () => {
    const consumed: MacroTotals = { calories: 2000, protein_g: 150, carbs_g: 200, fat_g: 60 };
    expect(earnedMacroXp(consumed, target, 4)).toBe(true);
  });

  it('el estado near (85-100%) no es over: sí otorga XP', () => {
    const consumed: MacroTotals = { calories: 1900, protein_g: 140, carbs_g: 190, fat_g: 58 };
    expect(earnedMacroXp(consumed, target, 4)).toBe(true);
  });

  it('XP_RULES define los cuatro tipos de evento con los valores esperados', () => {
    expect(XP_RULES).toEqual({ workout: 50, macros: 30, water: 20, streak_bonus: 5 });
  });
});
