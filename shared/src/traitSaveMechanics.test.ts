import { afterEach, describe, expect, it } from 'vitest';
import {
  computeArmorClass,
  passiveConditionImmunities,
  passiveFlagSource,
  passiveMadnessAdvantage,
  passiveSaveAdvantageVs,
  passiveSkillNotes,
  registerSpeciesDefs,
} from './index.js';
import type { SpeciesDef } from './species.js';
import type { CharacterSheet, InventoryItem } from './types.js';

// An invented species (no setting content) carrying the trait mechanics added for text-only traits.
const golem: SpeciesDef = {
  id: 'golem',
  name: 'Golem',
  speed: 30,
  features: [
    { id: 'g-bolt', name: 'Bolted Plates', description: '', passive: { armoredAcBonus: 1 } },
    { id: 'g-body', name: 'Clay Body', description: '', passive: { conditionImmune: ['poisoned'] } },
    { id: 'g-heavy', name: 'Heavy Frame', description: '', passive: { saveAdvantageVs: ['prone'] } },
    { id: 'g-slick', name: 'Slick', description: '', passive: { escapeGrappleAdvantage: true, grappleHoldDisadvantage: true } },
    { id: 'g-moon', name: 'Moon Blood', description: '', passive: { madnessAdvantageMoons: ['red'] } },
    { id: 'g-nose', name: 'Nose', description: '', passive: { skillNotes: [{ skill: 'survival', note: 'by scent' }] } },
  ],
};

const sheet = (over: Partial<CharacterSheet> = {}): CharacterSheet =>
  ({
    id: 's', ownerId: 'o', name: 'T', className: 'Fighter', level: 3, proficiencyBonus: 2,
    classes: [{ name: 'Fighter', level: 3 }],
    abilities: { str: 10, dex: 14, con: 10, int: 10, wis: 12, cha: 10 },
    saveProficiencies: [], skillProficiencies: [], skillExpertise: [], maxHp: 30, currentHp: 30, tempHp: 0,
    armorClass: 10, acOverride: null, speed: 30, initiativeMisc: 0, actions: [], damageRiders: [], resources: [],
    spellSlots: [], spells: [], feats: [], features: [], inventory: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '',
    ...over,
  }) as CharacterSheet;
const breastplate = { id: 'a', name: 'Breastplate', type: 'armor', equipped: true, armorBase: 14, armorCategory: 'medium' } as unknown as InventoryItem;

afterEach(() => registerSpeciesDefs([]));

describe('trait mechanics for saves, conditions, grapples and skills', () => {
  it('+1 AC only while wearing armor, only for that species', () => {
    registerSpeciesDefs([golem]);
    expect(computeArmorClass(sheet({ species: 'Golem', inventory: [breastplate] })).ac).toBe(14 + 2 + 1);
    expect(computeArmorClass(sheet({ species: 'Golem', inventory: [breastplate] })).source).toContain('Bolted Plates');
    expect(computeArmorClass(sheet({ species: 'Golem' })).ac).toBe(12); // unarmored: no bonus
    expect(computeArmorClass(sheet({ species: 'Other', inventory: [breastplate] })).ac).toBe(16); // control
  });

  it('condition immunity and save advantage against a condition', () => {
    registerSpeciesDefs([golem]);
    const g = sheet({ species: 'Golem' });
    expect(passiveConditionImmunities(g)).toEqual(['poisoned']);
    expect(passiveSaveAdvantageVs(g, 'prone')).toBe('Heavy Frame (Golem)');
    expect(passiveSaveAdvantageVs(g, 'charmed')).toBeNull();
    expect(passiveSaveAdvantageVs(sheet({ species: 'Other' }), 'prone')).toBeNull();
  });

  it('grapple flags, madness advantage under a named moon, skill reminders', () => {
    registerSpeciesDefs([golem]);
    const g = sheet({ species: 'Golem' });
    expect(passiveFlagSource(g, 'escapeGrappleAdvantage')).toBe('Slick (Golem)');
    expect(passiveFlagSource(g, 'grappleHoldDisadvantage')).toBe('Slick (Golem)');
    expect(passiveFlagSource(sheet(), 'escapeGrappleAdvantage')).toBeNull();
    expect(passiveMadnessAdvantage(g, 'red')).toBe('Moon Blood (Golem)');
    expect(passiveMadnessAdvantage(g, 'blue')).toBeNull();
    expect(passiveMadnessAdvantage(g, undefined)).toBeNull();
    expect(passiveSkillNotes(g, 'survival')).toEqual(['Nose: by scent']);
    expect(passiveSkillNotes(g, 'stealth')).toEqual([]);
  });
});
