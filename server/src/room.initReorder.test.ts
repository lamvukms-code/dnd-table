import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InitiativeEntry, Participant } from '@dnd-table/shared';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'An', role: 'player', connected: true } as Participant;
const ent = (id: string, initiative: number): InitiativeEntry => ({ id, name: id.toUpperCase(), initiative, isActive: false, hasGone: false });

/** Combat started with a(20) b(15) c(10) d(5), one turn ended: b acts now, a already went. */
function midCombat() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-init-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.initiative.entries = [ent('a', 20), ent('b', 15), ent('c', 10), ent('d', 5)];
  expect(room.apply(dm, { t: 'initStart' })).toBeNull();
  expect(room.apply(dm, { t: 'initNext' })).toBeNull();
  return room;
}
const order = (room: Room) => room.state.initiative.entries.map((e) => `${e.id}${e.isActive ? '!' : ''}${e.hasGone ? '*' : ''}`);

describe('DM initiative reorder', () => {
  it('moves a creature to act right after the current turn, and the round still ends on time', () => {
    const room = midCombat();
    expect(order(room)).toEqual(['b!', 'c', 'd', 'a*']);
    expect(room.apply(dm, { t: 'initReorder', order: ['b', 'd', 'c', 'a'] })).toBeNull();
    expect(order(room)).toEqual(['b!', 'd', 'c', 'a*']);
    room.apply(dm, { t: 'initNext' });
    expect(order(room)[0]).toBe('d!');
    room.apply(dm, { t: 'initNext' });
    expect(order(room)[0]).toBe('c!');
    room.apply(dm, { t: 'initNext' });
    expect(room.state.initiative.round).toBe(2);
    expect(order(room)).toEqual(['a!', 'b', 'd', 'c']);
  });

  it('players cannot reorder or shuffle; the DM can put someone in front of the active turn', () => {
    const room = midCombat();
    expect(room.apply(pl, { t: 'initReorder', order: ['b', 'd', 'c', 'a'] })).toBeTruthy();
    expect(room.apply(pl, { t: 'initShuffle' })).toBeTruthy();
    expect(order(room)).toEqual(['b!', 'c', 'd', 'a*']);
    expect(room.apply(dm, { t: 'initReorder', order: ['c', 'b', 'd', 'a'] })).toBeNull();
    expect(order(room)).toEqual(['c!', 'b', 'd', 'a*']);
    // one that already went, pulled to the front, goes again; nobody loses a turn for it
    expect(room.apply(dm, { t: 'initReorder', order: ['a', 'c', 'b', 'd'] })).toBeNull();
    expect(order(room)).toEqual(['a!', 'c', 'b', 'd']);
  });

  it('shuffle keeps the active turn and who still acts this round', () => {
    const room = midCombat();
    expect(room.apply(dm, { t: 'initShuffle' })).toBeNull();
    const o = order(room);
    expect(o[0]).toBe('b!');
    expect(o.slice(1, 3).sort()).toEqual(['c', 'd']);
    expect(o[3]).toBe('a*');
  });

  it('removing an entry mid-combat keeps the rotation (no re-sort by initiative)', () => {
    const room = midCombat();
    room.apply(dm, { t: 'initReorder', order: ['b', 'd', 'c', 'a'] });
    const without = room.state.initiative.entries.filter((e) => e.id !== 'a');
    expect(room.apply(dm, { t: 'initSet', entries: without })).toBeNull();
    expect(order(room)).toEqual(['b!', 'd', 'c']);
    expect(room.state.initiative.turnIndex).toBe(0);
  });
});
