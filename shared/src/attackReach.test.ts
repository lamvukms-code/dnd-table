import { describe, expect, it } from 'vitest';
import { attackMaxFeet, attackOutOfReach, meleeReachFeet } from './attackReach.js';
import { derivedActions } from './rules.js';
import type { CharacterSheet, InventoryItem } from './types.js';

const at = (x: number, y: number, size: 'medium' | 'large' = 'medium') => ({ x, y, size });

describe('melee reach', () => {
  it('5 ft by default, 10 ft with a Reach weapon or a stat block "reach 10 ft"', () => {
    expect(meleeReachFeet({ rangeText: '5 ft' })).toBe(5);
    expect(meleeReachFeet({ rangeText: '20/60 ft' })).toBe(5); // a dagger swung, not thrown
    expect(meleeReachFeet({ rangeText: 'Melee Attack Roll: +5, reach 10 ft. Hit: 7' })).toBe(10);
    expect(meleeReachFeet({ rangeText: 'Chạm' })).toBe(5);
    expect(meleeReachFeet({ rangeText: '5 ft', reachFeet: 10 })).toBe(10);
  });

  it('blocks a melee swing at a target 10 ft away, allows an adjacent one, counts a Large footprint', () => {
    const sword = { attackRange: 'melee' as const, rangeText: '5 ft' };
    expect(attackOutOfReach(sword, at(0, 0), at(1, 1))).toBeNull();
    expect(attackOutOfReach(sword, at(0, 0), at(2, 0))).toMatch(/10 ft.*tầm với cận chiến \(5 ft\)/);
    expect(attackOutOfReach({ ...sword, reachFeet: 10 }, at(0, 0), at(2, 0))).toBeNull();
    // a Large target at (2,0) covers (2..3, 0..1): its nearest square is 10 ft away from (0,0); from (1,0) adjacent
    expect(attackOutOfReach(sword, at(1, 0), at(2, 0, 'large'))).toBeNull();
  });
});

describe('ranged and spell range', () => {
  it('a bow reaches its long range (times a multiplier), not past it', () => {
    const bow = { attackRange: 'ranged' as const, rangeText: '80/320 ft' };
    expect(attackMaxFeet(bow)).toBe(320);
    expect(attackOutOfReach(bow, at(0, 0), at(64, 0))).toBeNull();
    expect(attackOutOfReach(bow, at(0, 0), at(65, 0))).toMatch(/ngoài tầm tối đa \(320 ft\)/);
    expect(attackMaxFeet({ ...bow, rangeMult: 2 })).toBe(640);
  });

  it('a spell attack stops at the spell range; unknown range never blocks', () => {
    expect(attackOutOfReach({ attackRange: 'ranged', attackKind: 'spell', rangeText: '120 ft' }, at(0, 0), at(25, 0))).toMatch(/120 ft/);
    expect(attackOutOfReach({ attackRange: 'ranged', attackKind: 'spell', rangeText: '120 ft' }, at(0, 0), at(24, 0))).toBeNull();
    expect(attackOutOfReach({ attackRange: 'ranged', rangeText: '' }, at(0, 0), at(99, 0))).toBeNull();
    expect(attackOutOfReach({ attackRange: 'melee', rangeText: '5 ft' }, undefined, at(9, 0))).toBeNull();
  });
});

describe('weapon rows carry their reach', () => {
  it('a glaive (Reach) row has reachFeet 10, a longsword none', () => {
    const w = (id: string, name: string): InventoryItem =>
      ({ id, name, type: 'weapon', quantity: 1, weight: 1, equipped: true, notes: '', damage: '1d10', proficient: true, rangeText: '5 ft' }) as InventoryItem;
    const sheet = { abilities: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiencyBonus: 2, inventory: [w('g', 'Glaive'), w('l', 'Longsword')], actions: [] } as unknown as CharacterSheet;
    const rows = derivedActions(sheet);
    expect(rows.find((r) => r.id === 'weapon:g')?.reachFeet).toBe(10);
    expect(rows.find((r) => r.id === 'weapon:l')?.reachFeet).toBeUndefined();
  });
});
