import { describe, expect, it } from 'vitest';
import { normalizeTravel, rollEncounter, travelDurationMs, travelProgress, type Cinematic, type EncounterTable } from './travel.js';

const table: EncounterTable = {
  id: 't',
  name: 'Road',
  die: 6,
  chance: 100,
  entries: [
    { min: 1, max: 2, text: 'wolves', monsters: [{ name: 'Wolf', count: '1d4' }] },
    { min: 3, max: 6, text: 'nothing much' },
  ],
};
/** A die that returns the queued faces in order. */
const faces = (...fs: number[]) => () => fs.shift() ?? 1;

describe('random encounter roll', () => {
  it('always rolls the table at 100% and picks the row the die lands on', () => {
    const r = rollEncounter(table, faces(2), () => 3);
    expect(r).toMatchObject({ hit: true, roll: 2, text: 'wolves', monsters: [{ name: 'Wolf', count: 3 }] });
    expect(r.chanceRoll).toBeUndefined();
    expect(rollEncounter(table, faces(5), () => 1)).toMatchObject({ hit: true, roll: 5, text: 'nothing much', monsters: [] });
  });

  it('with a chance below 100, a d100 above it means nothing happens (control: at or below rolls the table)', () => {
    const t = { ...table, chance: 30 };
    expect(rollEncounter(t, faces(31, 1), () => 1)).toEqual({ tableName: 'Road', chanceRoll: 31, hit: false });
    expect(rollEncounter(t, faces(30, 1), () => 1)).toMatchObject({ hit: true, chanceRoll: 30, roll: 1 });
  });

  it('a roll no row covers is a miss; a monster count is never below 1', () => {
    const gap = { ...table, entries: [{ min: 1, max: 1, text: 'x', monsters: [{ name: 'A', count: '0' }] }] };
    expect(rollEncounter(gap, faces(4), () => 1)).toMatchObject({ hit: false, roll: 4 });
    expect(rollEncounter(gap, faces(1), () => 0).monsters?.[0].count).toBe(1);
    const blank = { ...table, entries: [{ min: 1, max: 6, text: '  ' }] };
    expect(rollEncounter(blank, faces(3), () => 1)).toMatchObject({ hit: false, roll: 3 });
  });
});

describe('journey timing', () => {
  const c = { id: 'c', kind: 'travel', seq: 0, startedAt: 1000, durationMs: 10_000, base: 0.2, from: null, to: { name: 'B' }, onMap: false, hours: 1, mode: 'walk' } as Extract<Cinematic, { kind: 'travel' }>;
  it('progress runs from base, clamps at 1, and freezes while stopped', () => {
    expect(travelProgress(c, 1000)).toBeCloseTo(0.2);
    expect(travelProgress(c, 6000)).toBeCloseTo(0.7);
    expect(travelProgress(c, 99_999)).toBe(1);
    expect(travelProgress({ ...c, pausedAt: 0.4 }, 99_999)).toBe(0.4);
  });
  it('a few seconds, longer for longer trips, capped', () => {
    expect(travelDurationMs(0)).toBe(5000);
    expect(travelDurationMs(3)).toBe(8500);
    expect(travelDurationMs(100)).toBe(14000);
  });
});

describe('normalizeTravel', () => {
  it('drops duplicates and bad links, clamps pins and ranges, keeps only /art/ maps', () => {
    const n = normalizeTravel({
      mapUrl: 'https://evil.example/x.png',
      currentId: 'gone',
      tables: [{ ...table, die: 6, chance: 140, entries: [{ min: 0, max: 99, text: 'all' }] }, { ...table, name: 'dup' }],
      locations: [
        { id: 'a', name: 'A', x: 1.5, y: -1, tableId: 't' },
        { id: 'a', name: 'dup' },
        { id: 'b', name: '', x: 0.5, tableId: 'nope' },
      ],
    });
    expect(n.mapUrl).toBeUndefined();
    expect(n.currentId).toBeUndefined();
    expect(n.tables).toHaveLength(1);
    expect(n.tables[0]).toMatchObject({ chance: 100, entries: [{ min: 1, max: 6 }] });
    expect(n.locations).toEqual([
      { id: 'a', name: 'A', x: 1, y: 0, tableId: 't', sceneId: undefined, note: undefined },
      { id: 'b', name: 'b', sceneId: undefined, tableId: undefined, note: undefined },
    ]);
    expect(normalizeTravel({ mapUrl: '/art/travel/city.webp', locations: [{ id: 'a', name: 'A' }], currentId: 'a' })).toMatchObject({ mapUrl: '/art/travel/city.webp', currentId: 'a' });
    expect(normalizeTravel(null)).toEqual({ locations: [], tables: [], mapUrl: undefined, currentId: undefined });
  });
});
