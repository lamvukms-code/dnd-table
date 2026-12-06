import { describe, expect, it } from 'vitest';
import { alwaysPreparedGrants, syncAlwaysPrepared } from './alwaysPrepared.js';
import { poolFreeCast } from './classFeatures.js';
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

describe("Favored Enemy (Ranger): Hunter's Mark", () => {
  const ranger = (level: number, used?: number) =>
    ({
      level,
      className: 'Ranger',
      classes: [{ name: 'Ranger', level }],
      abilities: { str: 10, dex: 16, con: 12, int: 10, wis: 14, cha: 10 },
      spells: [],
      spellSlots: [],
      subclassUses: used == null ? undefined : { 'ranger-favored-enemy': used },
    }) as unknown as CharacterSheet;

  it('is always prepared from Ranger 1', () => {
    const next = syncAlwaysPrepared(ranger(1), [], id);
    const hm = next.spells.find((s) => s.name === "Hunter's Mark");
    expect(hm?.alwaysPrepared).toBe('Favored Enemy');
    expect(hm?.level).toBe(1);
    expect(hm?.castKind).toBe('rider');
    expect(alwaysPreparedGrants(pal(5), []).some((g) => g.name === "Hunter's Mark")).toBe(false);
  });

  it('free casts follow the class table and the spent uses', () => {
    expect(poolFreeCast(ranger(3), "Hunter's Mark")).toMatchObject({ id: 'ranger-favored-enemy', left: 2, max: 2 });
    expect(poolFreeCast(ranger(5, 1), "hunter's mark")).toMatchObject({ left: 2, max: 3 });
    expect(poolFreeCast(ranger(3, 2), "Hunter's Mark")?.left).toBe(0);
    expect(poolFreeCast(ranger(3), 'Hex')).toBeNull();
    expect(poolFreeCast(pal(5), "Hunter's Mark")).toBeNull();
  });
});
