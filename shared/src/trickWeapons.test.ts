import { describe, expect, it } from 'vitest';
import { blankSheetForTests } from './visibility.testutil.js';
import { computeArmorClass, derivedActions } from './rules.js';
import { lockFeaturePicks } from './classFeatures.js';
import { inventoryItemsFromPreset, normalizeTrickWeapons, switchTrickForm, trickGroups } from './trickWeapons.js';
import type { CharacterSheet, EquipmentPreset } from './types.js';

// A neutral two-form weapon: a sword and a shield that lock into a polearm.
const PRESET: EquipmentPreset = {
  id: 'test-trick',
  name: 'Test Folding Arm',
  type: 'weapon',
  weight: 7,
  attackBonusMisc: 1,
  damageBonusMisc: 1,
  trick: {
    note: 'Bonus action to switch.',
    forms: [
      {
        label: 'Sword & shield',
        parts: [
          { name: 'Shortsword', weaponAbility: 'finesse', damage: '1d6', damageType: 'piercing', rangeText: '5 ft', attackRange: 'melee' },
          { name: 'Shield', type: 'shield', armorBase: 2 },
        ],
      },
      { label: 'Glaive', parts: [{ name: 'Glaive', weaponAbility: 'str', damage: '1d10', damageType: 'slashing', rangeText: '10 ft', attackRange: 'melee' }] },
    ],
  },
};
let n = 0;
const id = () => `id${++n}`;

function sheetWith(): CharacterSheet {
  const s = { ...blankSheetForTests('p', 'Hunter'), className: 'Fighter' };
  const items = inventoryItemsFromPreset(PRESET, id);
  // pick it up: the first form's parts in hand
  return { ...s, inventory: items.map((i) => (i.trick!.form === 0 ? { ...i, equipped: true } : i)) };
}
const weaponNames = (s: CharacterSheet) => derivedActions(s).filter((a) => a.id.startsWith('weapon:')).map((a) => a.name);

describe('trick weapons', () => {
  it('a preset becomes one row per part of both forms, sharing a group; weight and bonus land right', () => {
    const items = inventoryItemsFromPreset(PRESET, id);
    expect(items.map((i) => i.name)).toEqual(['Test Folding Arm: Shortsword', 'Test Folding Arm: Shield', 'Test Folding Arm: Glaive']);
    expect(new Set(items.map((i) => i.trick!.group)).size).toBe(1);
    expect(items.map((i) => i.weight)).toEqual([7, 0, 0]);
    expect(items.map((i) => i.attackBonusMisc)).toEqual([1, undefined, 1]);
    expect(items[1].type).toBe('shield');
  });

  it('only the form in hand gives attacks and AC; switching swaps them', () => {
    const s = sheetWith();
    const acSword = computeArmorClass(s).ac;
    expect(weaponNames(s)).toEqual(['Test Folding Arm: Shortsword']);
    const t = switchTrickForm(s, s.inventory[0].trick!.group);
    expect(weaponNames(t)).toEqual(['Test Folding Arm: Glaive']);
    expect(computeArmorClass(t).ac).toBe(acSword - 2); // the shield went into the glaive
    expect(trickGroups(t)[0]).toMatchObject({ form: 1, equipped: true, labels: ['Sword & shield', 'Glaive'] });
    // and back
    expect(weaponNames(switchTrickForm(t, s.inventory[0].trick!.group))).toEqual(['Test Folding Arm: Shortsword']);
  });

  it('a weapon not in hand stays put away when switched', () => {
    const s = sheetWith();
    const away = { ...s, inventory: s.inventory.map((i) => ({ ...i, equipped: false })) };
    const t = switchTrickForm(away, s.inventory[0].trick!.group);
    expect(t.inventory.every((i) => !i.equipped)).toBe(true);
  });

  it('both forms ticked at once (a hand-edited save): the other form is put away, and gives nothing meanwhile', () => {
    const s = sheetWith();
    const both = { ...s, inventory: s.inventory.map((i) => ({ ...i, equipped: true })) };
    expect(weaponNames(both)).toEqual(['Test Folding Arm: Shortsword']);
    const fixed = normalizeTrickWeapons(both);
    expect(fixed.inventory.filter((i) => i.equipped).map((i) => i.trick!.form)).toEqual([0, 0]);
  });

  it('a form entry for a weapon no longer carried is dropped', () => {
    const s = { ...blankSheetForTests('p', 'X'), trickForms: { gone: 1 as const } };
    expect(normalizeTrickWeapons(s).trickForms).toBeUndefined();
  });
});

describe('learned options stay learned (player saves)', () => {
  it('unticking an option is undone; new picks are added after the known ones', () => {
    expect(lockFeaturePicks({ f: ['A', 'B'] }, { f: ['B'] })).toEqual({ f: ['A', 'B'] });
    expect(lockFeaturePicks({ f: ['A', 'B'] }, { f: ['C', 'A'] })).toEqual({ f: ['A', 'B', 'C'] });
    // swapping (untick A, tick C) keeps A and adds C — the count cap then shows only the first ones
    expect(lockFeaturePicks({ f: ['A'] }, { f: ['C'] })).toEqual({ f: ['A', 'C'] });
    expect(lockFeaturePicks(undefined, { f: ['A'] })).toEqual({ f: ['A'] });
    expect(lockFeaturePicks({ f: ['A'] }, undefined)).toEqual({ f: ['A'] });
  });
});
