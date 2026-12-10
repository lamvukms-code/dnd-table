import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Participant } from '@dnd-table/shared';
import { Room } from './room.js';

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pc: Participant = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-moonpair-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, pc);
  return room;
}
const set = (room: Room, key: string | null, slot?: 2, who = dm) =>
  room.apply(who, { t: 'setMoon', moon: key ? { key, name: key.toUpperCase() } : null, ...(slot ? { slot } : {}) });

describe('two moons in the sky', () => {
  it('a second moon needs a first one, and a different one', () => {
    const room = setup();
    expect(set(room, 'a', 2)).toBeTruthy();
    expect(room.state.moon2 ?? null).toBeNull();
    set(room, 'a');
    expect(set(room, 'a', 2)).toBeTruthy();
    expect(set(room, 'b', 2)).toBeFalsy();
    expect(room.state.moon?.key).toBe('a');
    expect(room.state.moon2?.key).toBe('b');
  });

  it('the main moon setting leaves the second one up as the main one; setting both clears both', () => {
    const room = setup();
    set(room, 'a');
    set(room, 'b', 2);
    set(room, null);
    expect(room.state.moon?.key).toBe('b');
    expect(room.state.moon2 ?? null).toBeNull();
    set(room, 'c', 2);
    set(room, 'b', 2); // b is the main moon now: refused
    expect(room.state.moon2?.key).toBe('c');
    set(room, null, 2);
    expect(room.state.moon2).toBeNull();
    expect(room.state.moon?.key).toBe('b');
  });

  it('raising the second moon as the main one does not leave it up twice; players cannot change moons', () => {
    const room = setup();
    set(room, 'a');
    set(room, 'b', 2);
    set(room, 'b');
    expect(room.state.moon?.key).toBe('b');
    expect(room.state.moon2 ?? null).toBeNull();
    expect(set(room, 'c', 2, pc)).toBeTruthy();
    expect(room.state.moon2 ?? null).toBeNull();
  });
});
