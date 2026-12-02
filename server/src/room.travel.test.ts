import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Participant, TravelState } from '@dnd-table/shared';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'An', role: 'player', connected: true } as Participant;
const travel: TravelState = {
  locations: [
    { id: 'a', name: 'Chợ', x: 0.2, y: 0.3 },
    { id: 'b', name: 'Bến cảng', x: 0.6, y: 0.7, tableId: 'road' },
    { id: 'c', name: 'Trang viên' },
  ],
  tables: [{ id: 'road', name: 'Đường', die: 6, chance: 100, entries: [{ min: 1, max: 3, text: 'Sói', monsters: [{ name: 'Wolf', count: '2' }] }, { min: 4, max: 6, text: '' }] }],
};
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-travel-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  expect(room.apply(dm, { t: 'travelSet', state: travel })).toBeNull();
  return room;
}
/** Every die the server rolls comes up on its lowest face (or highest). */
const low = () => vi.spyOn(Math, 'random').mockReturnValue(0);
const high = () => vi.spyOn(Math, 'random').mockReturnValue(0.999);
const cine = (room: Room) => room.state.cinematic as Extract<NonNullable<typeof room.state.cinematic>, { kind: 'travel' }>;

afterEach(() => vi.restoreAllMocks());

describe('travel between places', () => {
  it('only the DM edits places or moves the party', () => {
    const room = setup();
    expect(room.apply(pl, { t: 'travelSet', state: { locations: [], tables: [] } })).toBeTruthy();
    expect(room.apply(pl, { t: 'travelStart', toId: 'b', hours: 1, mode: 'walk' })).toBeTruthy();
    expect(room.apply(pl, { t: 'restCinematic', rest: 'long' })).toBeTruthy();
    expect(room.state.travel?.locations).toHaveLength(3);
    expect(room.state.cinematic ?? null).toBeNull();
  });

  it('a journey between two pinned places is drawn on the map and passes the time', () => {
    const room = setup();
    const t0 = room.state.worldSeconds ?? 0;
    expect(room.apply(dm, { t: 'travelStart', fromId: 'a', toId: 'b', hours: 2, mode: 'carriage' })).toBeNull();
    const c = cine(room);
    expect(c).toMatchObject({ kind: 'travel', onMap: true, mapUrl: '/art/travel/city.webp', from: { name: 'Chợ', x: 0.2 }, to: { name: 'Bến cảng' }, hours: 2, mode: 'carriage' });
    expect((room.state.worldSeconds ?? 0) - t0).toBe(7200);
    // control: one end off the map → parchment
    room.apply(dm, { t: 'cinematicEnd' });
    room.apply(dm, { t: 'travelStart', fromId: 'a', toId: 'c', hours: 0, mode: 'walk' });
    expect(cine(room)).toMatchObject({ onMap: false, mapUrl: undefined });
  });

  it('arriving switches to the destination scene and records where the party is; ending early does not', () => {
    const room = setup();
    const firstScene = room.state.activeSceneId;
    room.apply(dm, { t: 'sceneCreate', name: 'Bến cảng' });
    const port = room.state.scenes.find((s) => s.id !== firstScene)!;
    room.apply(dm, { t: 'sceneActivate', id: firstScene });
    room.apply(dm, { t: 'travelSet', state: { ...travel, locations: travel.locations.map((l) => (l.id === 'b' ? { ...l, sceneId: port.id } : l)) } });
    room.apply(dm, { t: 'travelStart', fromId: 'a', toId: 'b', hours: 1, mode: 'walk' });
    room.apply(dm, { t: 'cinematicEnd' });
    expect(room.state.activeSceneId).toBe(firstScene);
    expect(room.state.travel?.currentId).toBeUndefined();
    room.apply(dm, { t: 'travelStart', fromId: 'a', toId: 'b', hours: 1, mode: 'walk' });
    room.apply(dm, { t: 'cinematicEnd', arrive: true });
    expect(room.state.cinematic).toBeNull();
    expect(room.state.activeSceneId).toBe(port.id);
    expect(room.state.travel?.currentId).toBe('b');
    // the next trip starts from there by default
    room.apply(dm, { t: 'travelStart', toId: 'a', hours: 1, mode: 'walk' });
    expect(cine(room).from?.name).toBe('Bến cảng');
  });
});

describe('random encounters on the road', () => {
  it('a hit stops the party: players get a public "blocked" line, the details stay DM-only', () => {
    const room = setup();
    room.apply(dm, { t: 'travelStart', fromId: 'a', toId: 'b', hours: 1, mode: 'walk' });
    low();
    expect(room.apply(dm, { t: 'travelEncounter' })).toBeNull(); // the destination's table by default
    const c = cine(room);
    expect(c.pausedAt).toBeTypeOf('number');
    expect(c.encounter).toMatchObject({ hit: true, publicText: '⚠ Bị chặn đường!', detail: { roll: 1, text: 'Sói', monsters: [{ name: 'Wolf', count: 2 }] } });
    const logs = room.state.rollLog.slice(-2);
    expect(logs[0]).toMatchObject({ private: true });
    expect(logs[0].label).toContain('Sói');
    expect(logs[1].private).toBeFalsy();
    expect(logs[1].label).toContain('bị chặn đường');
    expect(logs[1].label).not.toContain('Sói');
    // no second roll while stopped; resuming carries on from where it stopped
    expect(room.apply(dm, { t: 'travelEncounter' })).toBeTruthy();
    const at = c.pausedAt!;
    expect(room.apply(dm, { t: 'travelResume' })).toBeNull();
    expect(cine(room)).toMatchObject({ seq: 1, base: at, pausedAt: undefined, encounter: undefined });
  });

  it('a miss tells only the DM and the party keeps going (control)', () => {
    const room = setup();
    room.apply(dm, { t: 'travelStart', fromId: 'a', toId: 'b', hours: 1, mode: 'walk' });
    const before = room.state.rollLog.length;
    high();
    room.apply(dm, { t: 'travelEncounter', tableId: 'road' });
    expect(cine(room).pausedAt).toBeUndefined();
    expect(cine(room).encounter).toMatchObject({ hit: false });
    const added = room.state.rollLog.slice(before);
    expect(added).toHaveLength(1);
    expect(added[0].private).toBe(true);
  });

  it('a one-sided table never crashes the dice parser: it always lands on 1', () => {
    const room = setup();
    room.apply(dm, { t: 'travelSet', state: { ...travel, tables: [...travel.tables, { id: 'd1', name: 'Luôn', die: 1, chance: 100, entries: [{ min: 1, max: 1, text: 'Phục kích' }] }] } });
    room.apply(dm, { t: 'travelStart', fromId: 'a', toId: 'b', hours: 1, mode: 'walk' });
    expect(room.apply(dm, { t: 'travelEncounter', tableId: 'd1' })).toBeNull();
    expect(cine(room).encounter).toMatchObject({ hit: true, detail: { roll: 1, text: 'Phục kích' } });
  });

  it('needs a journey on and a table to roll on', () => {
    const room = setup();
    expect(room.apply(dm, { t: 'travelEncounter', tableId: 'road' })).toBeTruthy();
    room.apply(dm, { t: 'travelStart', fromId: 'b', toId: 'c', hours: 1, mode: 'walk' });
    expect(room.apply(dm, { t: 'travelEncounter' })).toBeTruthy(); // 'c' has no table
  });
});

describe('rest animation', () => {
  it('the DM shows a short or long rest to everyone', () => {
    const room = setup();
    room.apply(dm, { t: 'restCinematic', rest: 'long' });
    expect(room.state.cinematic).toMatchObject({ kind: 'rest', rest: 'long', durationMs: 6500 });
    room.apply(dm, { t: 'cinematicEnd' });
    expect(room.state.cinematic).toBeNull();
  });
});
