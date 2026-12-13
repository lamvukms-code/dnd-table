import { describe, expect, it } from 'vitest';
import type { CharacterSheet } from './types.js';
import { eyeAmmo, eyeBeamDice, fireEye, reloadEyes, sacrificeEye } from './pactEyes.js';
import { resolveFeatureFormula } from './featureActions.js';

const sheet = (level: number, used = 0, extra: Partial<CharacterSheet> = {}): CharacterSheet =>
  ({
    id: 's', name: 'W', level, classes: [{ name: 'Warlock', level }], abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 },
    proficiencyBonus: 3, features: [], spellSlots: [], pactSlots: { level: 3, max: 2, used }, ...extra,
  }) as unknown as CharacterSheet;

describe('pact eyes', () => {
  it('reload fills each eye with the cantrip tier, fire empties one eye', () => {
    const s = sheet(5);
    expect(eyeAmmo(s)).toEqual([0, 0]);
    const loaded = { ...s, ...reloadEyes(s) };
    expect(eyeAmmo(loaded)).toEqual([2, 2]);
    const r = fireEye(loaded);
    expect(typeof r).not.toBe('string');
    if (typeof r === 'string') return;
    expect(r.beams).toBe(2);
    expect(eyeAmmo({ ...loaded, ...r.patch })).toEqual([2, 0]);
  });
  it('a reaction shot spends one round; empty eyes refuse (control)', () => {
    const loaded = { ...sheet(11), pactEyeAmmo: [3] , pactSlots: { level: 5, max: 1, used: 0 } } as CharacterSheet;
    const r = fireEye(loaded, true);
    if (typeof r === 'string') throw new Error(r);
    expect(r.beams).toBe(1);
    expect(eyeAmmo({ ...loaded, ...r.patch })).toEqual([2]);
    expect(typeof fireEye(sheet(5))).toBe('string');
  });
  it('sacrificing spends a pact slot and drops the emptiest eye', () => {
    const s = { ...sheet(5), pactEyeAmmo: [2, 0] } as CharacterSheet;
    const p = sacrificeEye(s);
    if (typeof p === 'string') throw new Error(p);
    expect(p.pactSlots?.used).toBe(1);
    expect(eyeAmmo({ ...s, ...p })).toEqual([2]);
    expect(typeof sacrificeEye(sheet(5, 2))).toBe('string');
  });
  it('beam damage adds CHA only with Agonizing Blast', () => {
    expect(eyeBeamDice(sheet(5))).toBe('1d12');
    expect(eyeBeamDice(sheet(5, 0, { features: [{ name: 'Agonizing Blast' }] as never }))).toBe('1d12+3');
  });
  it('(N+C)d12 formula', () => {
    expect(resolveFeatureFormula('{ctier+pslot}d12', sheet(5))).toBe('5d12');
    expect(resolveFeatureFormula('{ctier+pslot+2}d12', sheet(11))).toBe('8d12');
    expect(resolveFeatureFormula('{pslot}d12', sheet(3))).toBe('3d12');
  });
});
