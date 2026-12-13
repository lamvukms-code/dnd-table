import { describe, expect, it } from 'vitest';
import type { CharacterSheet } from './types.js';
import { computeOtherSpeeds } from './derived.js';

const monk = (otherSpeeds?: CharacterSheet['otherSpeeds']) =>
  ({ speed: 30, classes: [{ name: 'Monk', level: 3 }], level: 3, className: 'Monk', inventory: [], features: [], otherSpeeds }) as unknown as CharacterSheet;

describe('computeOtherSpeeds', () => {
  it("'walk' follows the walking speed with class bonuses; numbers stay as set", () => {
    expect(computeOtherSpeeds(monk({ climb: 'walk', swim: 20 }))).toEqual([
      { kind: 'climb', label: 'Leo', speed: 40, walk: true },
      { kind: 'swim', label: 'Bơi', speed: 20, walk: false },
    ]);
  });
  it('no other speeds: nothing shown (control)', () => {
    expect(computeOtherSpeeds(monk())).toEqual([]);
    expect(computeOtherSpeeds(monk({ fly: 0 }))).toEqual([]);
  });
});
