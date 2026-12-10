import { afterEach, describe, expect, it } from 'vitest';
import { registerFeatureDefs } from './featurePassives.js';
import { sneakStealOf, sneakStealOnHit } from './strikeOptions.js';
import type { SubclassFeatureDef } from './classFeatures.js';
import type { CharacterSheet } from './types.js';

// a made-up subclass (no setting content)
const DEFS: SubclassFeatureDef[] = [
  {
    id: 'steal', class: 'rogue', subclass: 'Test Pickpocket', level: 3, name: 'Lift', description: '',
    passive: { sneakSteal: { label: 'Lift', amountByLevel: { 3: 1, 5: 2 }, save: 'cha', dc: 'dc:dex', rounds: 10, tempHpCap: 'lvl+mod:dex' } },
  },
];
const rogue = (level: number, subclass = 'Test Pickpocket'): CharacterSheet =>
  ({
    id: 's', ownerId: 'o', name: 'T', className: 'Rogue', subclass, level, proficiencyBonus: level >= 5 ? 3 : 2,
    classes: [{ name: 'Rogue', subclass, level }],
    abilities: { str: 10, dex: 18, con: 12, int: 10, wis: 10, cha: 10 },
    saveProficiencies: [], skillProficiencies: [], skillExpertise: [], maxHp: 20, currentHp: 20, tempHp: 0,
    armorClass: 10, acOverride: null, speed: 30, initiativeMisc: 0, actions: [], damageRiders: [], resources: [],
    spellSlots: [], spells: [], feats: [], features: [], inventory: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '',
  }) as CharacterSheet;

describe('sneak steal', () => {
  registerFeatureDefs(DEFS);
  afterEach(() => registerFeatureDefs(DEFS));
  it('only the subclass has it; amount and DC follow the level', () => {
    expect(sneakStealOf(rogue(3, 'Other'))).toBeNull();
    expect(sneakStealOf(rogue(3))).toMatchObject({ amount: 1, dc: 14, tempHpCap: 7 });
    expect(sneakStealOf(rogue(5))).toMatchObject({ amount: 2, dc: 15, tempHpCap: 9 });
  });
  it('builds the save, the loss on the target and the gain on the thief', () => {
    const o = sneakStealOnHit(rogue(5), 'dex', 'hp', { round: 3, sheetId: 's' })!;
    expect(o.save).toEqual({ ability: 'cha', dc: 15 });
    expect(o.effect).toMatchObject({ abilityScoreMod: { ability: 'dex', amount: -2 }, stolenBy: 's', expiresRound: 13 });
    expect(o.selfEffect).toMatchObject({ abilityScoreMod: { ability: 'dex', amount: 2 }, expiresRound: 13 });
    expect(o.drain).toEqual({ dice: '1d6', type: 'necrotic' });
    const ac = sneakStealOnHit(rogue(3), 'ac', 'temp', { round: 1, sheetId: 's' })!;
    expect(ac.effect?.acBonus).toBe(-1);
    expect(ac.selfEffect?.acBonus).toBe(1);
    expect(ac.stealTempHp).toBe(7);
    expect(sneakStealOnHit(rogue(3, 'Other'), 'ac', undefined, { round: 1 })).toBeNull();
  });
});
