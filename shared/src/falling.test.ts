import { afterEach, describe, expect, it } from 'vitest';
import { fallDice, fallTraits, jumpDistances, registerSpeciesDefs } from './index.js';
import type { SpeciesDef } from './species.js';
import { blankSheetForTests } from './visibility.testutil.js';
import type { CharacterSheet } from './types.js';

// Invented species (no setting content).
const cat: SpeciesDef = { id: 'c', name: 'Cat', speed: 30, features: [{ id: 'c-f', name: 'Soft Landing', description: '', passive: { fall: { reducePerLevel: 5, noProne: true } } }] };
const hare: SpeciesDef = { id: 'h', name: 'Hare', speed: 30, features: [{ id: 'h-j', name: 'Long Legs', description: '', passive: { jumpMultiplier: 2 } }] };
const sheet = (species: string, level = 3, str = 16) =>
  Object.assign(blankSheetForTests('s', 't'), { species, level, abilities: { str, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }) as CharacterSheet;

afterEach(() => registerSpeciesDefs([]));

describe('falling and jumping', () => {
  it('1d6 per full 10 ft, at most 20d6', () => {
    expect(fallDice(5)).toBe(0);
    expect(fallDice(10)).toBe(1);
    expect(fallDice(35)).toBe(3);
    expect(fallDice(500)).toBe(20);
  });

  it('a landing trait: −5 × level and no prone; control: another species', () => {
    registerSpeciesDefs([cat, hare]);
    expect(fallTraits(sheet('Cat', 3))).toEqual({ reduce: 15, noProne: true, why: ['Soft Landing'] });
    expect(fallTraits(sheet('Hare'))).toEqual({ reduce: 0, noProne: false, why: [] });
  });

  it('jump = STR score long, 3 + STR mod high; a trait doubles both', () => {
    registerSpeciesDefs([cat, hare]);
    expect(jumpDistances(sheet('Cat', 3, 16))).toMatchObject({ long: 16, high: 6, multiplier: 1 });
    expect(jumpDistances(sheet('Hare', 3, 16))).toMatchObject({ long: 32, high: 12, multiplier: 2, why: ['Long Legs'] });
  });
});
