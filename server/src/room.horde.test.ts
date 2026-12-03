import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Participant } from '@dnd-table/shared';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;

function room() {
  const file = join(mkdtempSync(join(tmpdir(), 'room-horde-')), 'room.json');
  const r = new Room(file, join(tmpdir(), 'none-bestiary.json'));
  r.state.participants.push(dm, pl);
  return r;
}

describe('horde swarm actions (server)', () => {
  it('only the DM runs it; nights, defence, manual changes and undo', () => {
    const r = room();
    const seed = { horde: 6, decay: 2, settlements: [{ id: 'a', name: 'A', supplies: 10 }, { id: 'b', name: 'B', supplies: 4 }] };
    expect(r.apply(pl, { t: 'hordeReplace', state: seed } as never)).toBeTruthy();
    expect(r.state.horde).toBeUndefined();
    r.apply(dm, { t: 'hordeReplace', state: seed } as never);
    expect(r.apply(pl, { t: 'hordeNight', defended: [] } as never)).toBeTruthy();
    const sup = () => Object.fromEntries(r.state.horde!.settlements.map((s) => [s.id, s.supplies]));

    r.apply(dm, { t: 'hordeNight', defended: ['b'] } as never);
    expect(sup()).toEqual({ a: 8, b: 2 });
    expect(r.state.horde!.horde).toBe(6);

    r.apply(dm, { t: 'hordeAdjust', delta: 1, label: 'NPC chết' } as never);
    r.apply(dm, { t: 'hordeNight', defended: [] } as never);
    expect(r.state.horde!.settlements.find((s) => s.id === 'b')!.lost).toBe(true);
    expect(r.state.horde!.horde).toBe(9); // split 7: A 3, B (weaker) 4 → B loses 4 − 2 = 2

    r.apply(dm, { t: 'hordeUndo' } as never);
    expect(sup()).toEqual({ a: 8, b: 2 });
    expect(r.state.horde!.horde).toBe(7);

    r.apply(dm, { t: 'hordeSettlementUpsert', settlement: { id: 'c', name: 'C', supplies: 9 } } as never);
    r.apply(dm, { t: 'hordeSupplies', changes: [{ settlementId: 'b', delta: 5 }] } as never);
    expect(sup()).toEqual({ a: 8, b: 7, c: 9 });
    // editing a settlement keeps its supplies (they change only through nights / hordeSupplies)
    r.apply(dm, { t: 'hordeSettlementUpsert', settlement: { id: 'c', name: 'C2', supplies: 99 } } as never);
    expect(sup().c).toBe(9);
  });
});
