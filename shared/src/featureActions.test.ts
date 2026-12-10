import { describe, expect, it } from 'vitest';
import { resolveFeatureAttack, resolveFeatureDc, resolveFeatureFormula } from './featureActions.js';
import type { CharacterSheet } from './types.js';

const sh = { className: 'Fighter', level: 7, classes: undefined, proficiencyBonus: 3,
  abilities: { str: 16, dex: 12, con: 14, int: 8, wis: 13, cha: 10 } } as unknown as CharacterSheet;

describe('feature formulas', () => {
  it('substitutes pb / lvl / mods and folds constants', () => {
    expect(resolveFeatureFormula('1d6+mod:str', sh)).toBe('1d6+3');
    expect(resolveFeatureFormula('2*mod:con', sh)).toBe('4');
    expect(resolveFeatureFormula('2*lvl', sh, 'fighter')).toBe('14');
    expect(resolveFeatureFormula('1d8+mod:int', sh)).toBe('1d8-1');
    expect(resolveFeatureFormula('1d6+pb+mod:wis', sh)).toBe('1d6+4');
    expect(resolveFeatureFormula('lvl d4', sh)).toBe('7d4');
  });
  it('DCs and attack bonuses', () => {
    expect(resolveFeatureDc('dc:con', sh)).toBe(13);
    expect(resolveFeatureDc('dc:int|con', sh)).toBe(13);
    expect(resolveFeatureDc(15, sh)).toBe(15);
    expect(resolveFeatureAttack('str', sh)).toBe(6);
    expect(resolveFeatureAttack('finesse', sh)).toBe(6);
  });
});

import { buildFeatureEffect } from './featureActions.js';
import { syncAbilityFx } from './moonRules.js';
import type { ActiveEffect } from './types.js';

describe('ability-score steal effects', () => {
  const rogue = (lvl: number) => ({ ...sh, className: 'Rogue', level: lvl, id: 's1' }) as unknown as CharacterSheet;
  const steal = { label: 'x', kind: 'save' as const, effect: { name: 'Bị trộm', abilityScoreByLevel: { 3: '-1', 5: '-2' }, acBonusByLevel: { 3: '-1', 5: '-2' } } };
  it('grows with level and takes AC away', () => {
    const e3 = buildFeatureEffect(steal, rogue(3), 'rogue', 1, 'f', 'dex')!;
    expect(e3.abilityScoreMod).toEqual({ ability: 'dex', amount: -1 });
    expect(e3.acBonus).toBe(-1);
    const e5 = buildFeatureEffect(steal, rogue(5), 'rogue', 1, 'f', 'dex')!;
    expect(e5.abilityScoreMod).toEqual({ ability: 'dex', amount: -2 });
    expect(e5.acBonus).toBe(-2);
    expect(buildFeatureEffect(steal, rogue(3), 'rogue', 1, 'f')!.abilityScoreMod).toBeUndefined();
  });
  it('effect scores are written into the sheet and taken back when the effect ends', () => {
    const fx = (amount: number, ability: 'dex' | 'str' = 'dex') => ({ id: String(amount), name: 'n', abilityScoreMod: { ability, amount } }) as ActiveEffect;
    const holder = { abilities: { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 10 } } as { abilities: Record<'str'|'dex'|'con'|'int'|'wis'|'cha', number>; abilityFx?: Partial<Record<string, number>> };
    expect(syncAbilityFx(holder, [fx(-2)])).toBe(true);
    expect(holder.abilities.dex).toBe(12);
    expect(holder.abilityFx).toEqual({ dex: -2 });
    expect(syncAbilityFx(holder, [fx(-2)])).toBe(false); // already in step
    holder.abilities = { ...holder.abilities, dex: 13 }; // the player raises the score meanwhile: base 15
    syncAbilityFx(holder, [fx(1), fx(1), fx(-1, 'str')]); // gains don't stack
    expect(holder.abilities.dex).toBe(16);
    expect(holder.abilities.str).toBe(9);
    syncAbilityFx(holder, []);
    expect(holder.abilities).toMatchObject({ dex: 15, str: 10 });
    expect(holder.abilityFx).toBeUndefined();
  });
});
