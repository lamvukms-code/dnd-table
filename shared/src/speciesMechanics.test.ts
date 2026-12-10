import { afterEach, describe, expect, it } from 'vitest';
import { activePassives, derivedDefenses, featFeatureDefs, featureRiderParts, pickRandomType, registerSpeciesDefs, resolveRandomTypes } from './index.js';
import { buildFeatureEffect } from './featureActions.js';
import type { SpeciesDef } from './species.js';
import type { CharacterSheet, SheetAction } from './types.js';

// Invented species exercising trait mechanics (no setting content).
const scaled: SpeciesDef = {
  id: 'scaled',
  name: 'Scaled',
  speed: 30,
  features: [
    { id: 'sc-hide', name: 'Thick Hide', description: '', passive: { resist: ['cold'] } },
    { id: 'sc-plain', name: 'Plain', description: 'text only', uses: { max: 'prof', recharge: 'long' } },
    {
      id: 'sc-eye',
      name: 'Eye',
      description: '',
      uses: { max: 'prof', recharge: 'long' },
      actions: [{ label: 'Eye', kind: 'form', form: 'Eye', cost: 'bonus' }],
      passive: { whileForm: 'Eye', riders: [{ label: 'Eye', dice: 'mod:dex', type: 'same', scope: 'ranged', armed: true, noThrown: true }], turnEndHpLoss: { dice: '1d6', growBy: 1 } },
    },
  ],
};

const sheet = (over: Partial<CharacterSheet> = {}): CharacterSheet =>
  ({
    id: 's', ownerId: 'o', name: 'T', className: 'Fighter', level: 3, proficiencyBonus: 2,
    classes: [{ name: 'Fighter', level: 3 }],
    abilities: { str: 10, dex: 18, con: 10, int: 10, wis: 12, cha: 10 },
    saveProficiencies: [], skillProficiencies: [], skillExpertise: [], maxHp: 30, currentHp: 30, tempHp: 0,
    armorClass: 10, acOverride: null, speed: 30, initiativeMisc: 0, actions: [], damageRiders: [], resources: [],
    spellSlots: [], spells: [], feats: [], features: [], inventory: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '',
    ...over,
  }) as CharacterSheet;

const bow = { id: 'weapon:b', name: 'Longbow', attackRange: 'ranged', description: '' } as unknown as SheetAction;
const sword = { id: 'weapon:s', name: 'Sword', attackRange: 'melee', description: '' } as unknown as SheetAction;

afterEach(() => registerSpeciesDefs([]));

describe('species trait mechanics', () => {
  it('a trait passive applies only to a sheet of that species', () => {
    registerSpeciesDefs([scaled]);
    expect(derivedDefenses(sheet({ species: 'Scaled' }))?.resistances ?? []).toContain('cold');
    expect(derivedDefenses(sheet({ species: 'Other' }))?.resistances ?? []).not.toContain('cold'); // control
  });

  it('traits with buttons join the feature list with their pool; text-only traits stay out', () => {
    registerSpeciesDefs([scaled]);
    const defs = featFeatureDefs(sheet({ species: 'Scaled' }));
    const eye = defs.find((d) => d.id === 'sp:sc-eye');
    expect(eye?.uses).toEqual({ max: 'prof', recharge: 'long' });
    expect(eye?.subclass).toBe('species');
    expect(defs.some((d) => d.id === 'sp:sc-plain')).toBe(false);
  });

  it('a form-gated ranged rider: only in the form, only on ranged attacks, only when armed', () => {
    registerSpeciesDefs([scaled]);
    const armed = ['sp:sc-eye#0'];
    const inForm = sheet({ species: 'Scaled', activeForm: 'Eye', featureRidersArmed: armed });
    expect(featureRiderParts(inForm, 'weapon', bow, 'piercing')).toEqual([{ dice: '4', type: 'piercing', label: 'Eye' }]);
    expect(featureRiderParts(inForm, 'weapon', sword, 'slashing')).toEqual([]); // melee: no
    const knife = { id: 'weapon:k', name: 'Dagger', attackRange: 'ranged', description: '' } as unknown as SheetAction;
    const withKnife = { ...inForm, inventory: [{ id: 'k', name: 'Dagger', type: 'weapon', equipped: true }] } as unknown as CharacterSheet;
    expect(featureRiderParts(withKnife, 'weapon', knife, 'piercing')).toEqual([]); // thrown: no
    const withBow = { ...inForm, inventory: [{ id: 'b', name: 'Longbow', type: 'weapon', equipped: true }] } as unknown as CharacterSheet;
    expect(featureRiderParts(withBow, 'weapon', bow, 'piercing')).toHaveLength(1); // control: a bow still counts
    expect(featureRiderParts(sheet({ species: 'Scaled', featureRidersArmed: armed }), 'weapon', bow, 'piercing')).toEqual([]); // eye closed
    expect(featureRiderParts(sheet({ species: 'Scaled', activeForm: 'Eye' }), 'weapon', bow, 'piercing')).toEqual([]); // not armed
  });

  it('the HP-per-turn passive holds only while in the form', () => {
    registerSpeciesDefs([scaled]);
    const has = (s: CharacterSheet) => activePassives(s).some((p) => p.passive.turnEndHpLoss);
    expect(has(sheet({ species: 'Scaled', activeForm: 'Eye' }))).toBe(true);
    expect(has(sheet({ species: 'Scaled' }))).toBe(false);
  });
});

describe('random rider type', () => {
  it('picks one of the listed types', () => {
    expect(pickRandomType('random:fire|cold|acid', () => 0)).toBe('fire');
    expect(pickRandomType('random:fire|cold|acid', () => 0.999)).toBe('acid');
    expect(pickRandomType('random:fire|cold|acid', () => 0.5)).toBe('cold');
  });
  it('stays a spec in the preview and is rolled only when sent', () => {
    const parts = [{ dice: '1d8', type: 'piercing' }, { dice: '1d8', type: 'random:fire|cold', label: 'Shot' }];
    const out = resolveRandomTypes(parts, () => 0.9);
    expect(out[1]).toEqual({ dice: '1d8', type: 'cold', label: 'Shot (cold)' });
    expect(out[0]).toBe(parts[0]); // control: a plain part is untouched
  });
});

describe('feature effects', () => {
  it('rolls an AC bonus die by class level and carries burning / dodge fields', () => {
    const s = sheet({ className: 'Monk', classes: [{ name: 'Monk', level: 5 }], level: 5 });
    for (let i = 0; i < 30; i++) {
      const fx = buildFeatureEffect({ label: 'Keep', kind: 'effect', effect: { acBonusByLevel: { 3: '1d4', 5: '1d6' } } }, s, 'monk', 1, 'F');
      expect(fx!.acBonus).toBeGreaterThanOrEqual(1);
      expect(fx!.acBonus).toBeLessThanOrEqual(6);
    }
    const low = sheet({ className: 'Monk', classes: [{ name: 'Monk', level: 3 }] });
    const rolls = Array.from({ length: 60 }, () => buildFeatureEffect({ label: 'Keep', kind: 'effect', effect: { acBonusByLevel: { 3: '1d4', 5: '1d6' } } }, low, 'monk', 1, 'F')!.acBonus!);
    expect(Math.max(...rolls)).toBeLessThanOrEqual(4); // level 3: a d4, never above
    const burn = buildFeatureEffect(
      { label: 'Burn', kind: 'save', effect: { turnDamage: { dice: '1d4', type: 'fire', diceByLevel: { 5: '1d6' } }, attackersDisadvantage: true, noOpportunityAttacks: true } },
      s, 'monk', 1, 'F',
    );
    expect(burn).toMatchObject({ turnDamage: { dice: '1d6', type: 'fire' }, attackersDisadvantage: true, noOpportunityAttacks: true });
  });
});
