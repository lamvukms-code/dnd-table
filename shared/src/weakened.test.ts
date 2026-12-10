import { describe, expect, it } from 'vitest';
import { flatDamageBonus, lowerFlatBonus, weakenDamageParts } from './weakened.js';
import { actionDamageParts, derivedActions } from './rules.js';
import { buildFeatureEffect } from './featureActions.js';
import { blankSheetForTests } from './visibility.testutil.js';
import type { CharacterSheet, InventoryItem } from './types.js';

describe('weakened damage', () => {
  it('reads and lowers the flat bonus of a notation', () => {
    expect(flatDamageBonus('2d6+4')).toBe(4);
    expect(flatDamageBonus('1d8+3+1d6-1')).toBe(2);
    expect(lowerFlatBonus('1d8+5', 3)).toBe('1d8+2');
    expect(lowerFlatBonus('1d8+3', 3)).toBe('1d8');
    expect(lowerFlatBonus('4', 3)).toBe('1');
    expect(lowerFlatBonus('1d8+mod:str', 3)).toBe('1d8+mod:str');
  });
  it('a character part takes off exactly what the sheet added, once', () => {
    const one = weakenDamageParts([{ dice: '1d8+5', type: 'slashing', abilityBonus: 3 }, { dice: '1d6', type: 'fire' }]);
    expect(one.removed).toBe(3);
    expect(one.parts[0].dice).toBe('1d8+2');
    expect(one.parts[1].dice).toBe('1d6');
    expect(weakenDamageParts(one.parts).removed).toBe(0);
  });
  it('a stat block: the flat bonus goes only when it is the STR or DEX modifier', () => {
    const abil = { str: 18, dex: 12 };
    expect(weakenDamageParts([{ dice: '2d6+4', type: 'slashing' }], abil).parts[0].dice).toBe('2d6');
    expect(weakenDamageParts([{ dice: '2d6+7', type: 'slashing' }], abil).removed).toBe(0);
    expect(weakenDamageParts([{ dice: '2d6+4', type: 'slashing' }]).removed).toBe(0);
  });
  it('weapon rows tell how much of their damage is the ability modifier', () => {
    const sword = { id: 'w', name: 'Longsword', type: 'weapon', damage: '1d8', damageType: 'slashing', equipped: true, proficient: true, quantity: 1, weight: 3, notes: '' } as unknown as InventoryItem;
    const sheet = { ...blankSheetForTests('p', 'P'), abilities: { str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, inventory: [sword] } as CharacterSheet;
    const row = derivedActions(sheet).find((a) => a.name === 'Longsword')!;
    expect(row.abilityDamageMod).toBe(3);
    expect(actionDamageParts(sheet, row)[0].abilityBonus).toBe(3);
  });
  it('a feature button can place weakened, half speed, no reactions, until the end of the user\'s turn', () => {
    const sheet = { ...blankSheetForTests('p', 'P'), tokenId: 'tk' } as CharacterSheet;
    const e = buildFeatureEffect({ label: 'X', kind: 'effect', effect: { weakened: true, speedHalf: true, noReactions: true, untilEndOfYourTurn: true } }, sheet, undefined, 1, 'F')!;
    expect(e).toMatchObject({ weakened: true, speedHalf: true, noReactions: true, untilSourceTurnEnds: 1, sourceTokenId: 'tk' });
  });
});
