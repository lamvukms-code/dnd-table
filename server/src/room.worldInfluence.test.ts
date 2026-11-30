import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Participant } from '@dnd-table/shared';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;

describe('world influence actions (server)', () => {
  it('only the DM manages it; the pool stays at 1000 through seed, add, events and undo', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'room-wi-')), 'room.json');
    const room = new Room(file, join(tmpdir(), 'none-bestiary.json'));
    room.state.participants.push(dm, pl);
    const seed = { factions: [{ id: 'a', name: 'A', color: '#f00', points: 3 }, { id: 'b', name: 'B', color: '#0f0', points: 1 }] };
    expect(room.apply(pl, { t: 'worldInfluenceReplace', state: seed } as never)).toBeTruthy(); // error message
    expect(room.state.worldInfluence).toBeUndefined();
    room.apply(dm, { t: 'worldInfluenceReplace', state: seed } as never);
    const pts = () => Object.fromEntries(room.state.worldInfluence!.factions.map((f) => [f.id, f.points]));
    expect(pts()).toEqual({ a: 750, b: 250 });
    room.apply(dm, { t: 'worldFactionUpsert', faction: { id: 'c', name: 'C', color: '#00f', points: 100 } } as never);
    expect(pts()).toEqual({ a: 675, b: 225, c: 100 });
    room.apply(dm, { t: 'worldInfluenceApply', label: 'x', kind: 'player', changes: [{ factionId: 'c', delta: 100 }] } as never);
    expect(pts().c).toBe(200);
    expect(room.state.worldInfluence!.log).toHaveLength(1);
    expect(room.apply(pl, { t: 'worldInfluenceUndo' } as never)).toBeTruthy();
    room.apply(dm, { t: 'worldInfluenceUndo' } as never);
    expect(pts()).toEqual({ a: 675, b: 225, c: 100 });
  });
});
