import { afterEach, describe, expect, it } from 'vitest';
import { registerSpeciesDefs, registeredSpeciesDefs } from './featurePassives.js';
import { applySpecies } from './species.js';
import type { SpeciesDef } from './species.js';
import { tokenDarkvision } from './vision.js';
import { computeOtherSpeeds } from './derived.js';
import type { CharacterSheet } from './types.js';

// Invented species (no setting content); the name matches no built-in darkvision pattern.
const before = registeredSpeciesDefs();
afterEach(() => registerSpeciesDefs(before));
const def: SpeciesDef = { id: 't-sp', name: 'Mossfolk', speed: 30, darkvision: 90, otherSpeeds: { climb: 'walk' }, features: [] };
const sheet = { id: 's', name: 'S', className: 'Monk', level: 3, classes: [{ name: 'Monk', level: 3 }], speed: 25, features: [], spells: [], inventory: [], abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } as unknown as CharacterSheet;

describe('species senses and speeds from the local data', () => {
  it("a token sees as far in the dark as its sheet's species says", () => {
    registerSpeciesDefs([def]);
    expect(tokenDarkvision({}, { ...sheet, species: 'Mossfolk' })).toBe(90);
    expect(tokenDarkvision({}, sheet)).toBe(0); // control: no species
  });
  it('picking the species gives its climb speed (= walking speed)', () => {
    const next = applySpecies(sheet, def, () => 'x');
    expect(next.otherSpeeds?.climb).toBe('walk');
    expect(computeOtherSpeeds(next).find((o) => o.kind === 'climb')?.walk).toBe(true);
  });
});
