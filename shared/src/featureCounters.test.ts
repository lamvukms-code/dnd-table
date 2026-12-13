import { describe, expect, it } from 'vitest';
import { bumpCounters, countersOnRage, counterFeatures } from './featureCounters.js';
import { activePassives, passiveUnarmedDie, registerFeatureDefs } from './featurePassives.js';
import type { SubclassFeatureDef } from './classFeatures.js';
import type { CharacterSheet } from './types.js';

const DEFS = [
  { id: 'c-blood', class: 'barbarian', subclass: 'Path of Test Mass', level: 3, name: 'Fists', description: '', passive: { unarmed: { byLevel: { 3: '1d8' }, type: 'bludgeoning' } } },
  { id: 'c-mass', class: 'barbarian', subclass: 'Path of Test Mass', level: 3, name: 'Mass', description: '', counter: { label: 'Mass', max: 6, rage: true, onAttack: true, onDamage: true } },
  { id: 'c-force', class: 'barbarian', subclass: 'Path of Test Mass', level: 3, name: 'Force fists', description: '', passive: { whileCounter: { id: 'c-mass', min: 2 }, unarmed: { byLevel: { 3: '1d8' }, type: 'force' } } },
  { id: 'c-tail', class: 'barbarian', subclass: 'Path of Test Mass', level: 10, name: 'Tail', description: '', passive: { whileRaging: true, speed: { bonus: 10 } } },
] as SubclassFeatureDef[];

function sheet(patch: Partial<CharacterSheet> = {}): CharacterSheet {
  const level = patch.level ?? 3;
  return {
    id: 's1', name: 'T', className: 'Barbarian', subclass: 'Path of Test Mass', level,
    classes: [{ name: 'Barbarian', subclass: patch.subclass ?? 'Path of Test Mass', level }],
    abilities: { str: 16, dex: 12, con: 14, int: 8, wis: 10, cha: 8 }, inventory: [], spells: [], spellSlots: [],
    ...patch,
  } as unknown as CharacterSheet;
}

describe('feature counters', () => {
  it('finds the counter only on the matching subclass (control: other subclass has none)', () => {
    expect(counterFeatures(sheet(), DEFS).map((f) => f.id)).toEqual(['c-mass']);
    expect(counterFeatures(sheet({ subclass: 'Path of the Berserker' }), DEFS)).toEqual([]);
  });

  it('starts at 1 on Rage and drops to 0 when it ends', () => {
    expect(countersOnRage(sheet(), true, DEFS)?.featureCounters).toEqual({ 'c-mass': 1 });
    expect(countersOnRage(sheet({ featureCounters: { 'c-mass': 5 } }), false, DEFS)?.featureCounters).toEqual({ 'c-mass': 0 });
  });

  it('grows once per turn per source, only while raging, up to max', () => {
    const s = sheet({ raging: true, featureCounters: { 'c-mass': 1 } });
    const a = bumpCounters(s, 'attack', '1:0', DEFS)!;
    expect(a.patch.featureCounters).toEqual({ 'c-mass': 2 });
    const s2 = { ...s, ...a.patch } as CharacterSheet;
    // same turn, same source: no growth (control)
    expect(bumpCounters(s2, 'attack', '1:0', DEFS)?.grown ?? []).toEqual([]);
    // same turn, other source: grows
    expect(bumpCounters(s2, 'damage', '1:0', DEFS)!.patch.featureCounters).toEqual({ 'c-mass': 3 });
    // not raging: nothing
    expect(bumpCounters({ ...s2, raging: false }, 'attack', '2:0', DEFS)).toBeNull();
    // at max: stays
    expect(bumpCounters({ ...s2, featureCounters: { 'c-mass': 6 } }, 'attack', '3:0', DEFS)?.grown ?? []).toEqual([]);
  });

  it('switches the unarmed damage type at the threshold, and gates passives on Rage', () => {
    registerFeatureDefs(DEFS);
    expect(passiveUnarmedDie(sheet({ raging: true, featureCounters: { 'c-mass': 1 } }))?.type).toBe('bludgeoning');
    expect(passiveUnarmedDie(sheet({ raging: true, featureCounters: { 'c-mass': 2 } }))?.type).toBe('force');
    const lv10 = sheet({ level: 10 });
    expect(activePassives(lv10).some((p) => p.feature.id === 'c-tail')).toBe(false);
    expect(activePassives({ ...lv10, raging: true }).some((p) => p.feature.id === 'c-tail')).toBe(true);
    registerFeatureDefs([]);
  });
});
