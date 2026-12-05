import { describe, expect, it } from 'vitest';
import { alwaysPreparedGrants, syncAlwaysPrepared } from './alwaysPrepared.js';
import type { SubclassFeatureDef } from './classFeatures.js';
import type { CharacterSheet } from './types.js';

const defs = [
  {
    id: 'oath-x',
    class: 'paladin',
    subclass: 'Oath of X',
    level: 3,
    name: 'Oath Spells',
    description: '',
    alwaysPrepared: { 3: ['Faerie Fire', 'Homebrew Bolt'], 5: ['Moonbeam'] },
  },
] as SubclassFeatureDef[];

const pal = (level: number, spells: CharacterSheet['spells'] = []) =>
  ({
    level,
    className: 'Paladin',
    subclass: 'Oath of X',
    classes: [{ name: 'Paladin', subclass: 'Oath of X', level }],
    abilities: { str: 16, dex: 10, con: 12, int: 8, wis: 10, cha: 16 },
    spells,
    spellSlots: [],
  }) as unknown as CharacterSheet;

let n = 0;
const id = () => `s${n++}`;

describe('always-prepared spells', () => {
  it('grants Divine Smite at Paladin 2 and oath spells by level', () => {
    expect(alwaysPreparedGrants(pal(1), defs)).toEqual([]);
    expect(alwaysPreparedGrants(pal(3), defs).map((g) => g.name)).toEqual(['Divine Smite', 'Faerie Fire', 'Homebrew Bolt']);
    expect(alwaysPreparedGrants(pal(5), defs).map((g) => g.name)).toContain('Moonbeam');
  });
  it('adds missing ones, adopts a hand-added copy, is stable, drops ones no longer granted', () => {
    const hand = { id: 'h', name: 'faerie fire', level: 1, prepared: false, castKind: 'utility', concentration: false } as const;
    const s = syncAlwaysPrepared(pal(3, [hand]), defs, id);
    expect(s.spells.map((x) => [x.name, x.alwaysPrepared, x.prepared])).toEqual([
      ['faerie fire', 'Oath of X', true],
      ['Divine Smite', 'Paladin', true],
      ['Homebrew Bolt', 'Oath of X', true],
    ]);
    expect(s.spells.find((x) => x.name === 'Homebrew Bolt')?.level).toBe(1);
    expect(syncAlwaysPrepared(s, defs, id)).toBe(s);
    const down = syncAlwaysPrepared({ ...s, level: 1, classes: [{ name: 'Paladin', subclass: 'Oath of X', level: 1 }] } as CharacterSheet, defs, id);
    expect(down.spells).toEqual([]);
  });
});
