import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant, TokenStatblock } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { createToken } from './factory.js';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;
const sb = (name: string) => ({ name }) as TokenStatblock;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-tkname-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, pl);
  room.state.tokens.push(
    createToken({ label: 'Token', x: 0, y: 0, controllerId: 'p' }),
    createToken({ label: 'Token', x: 1, y: 0 }),
    createToken({ label: 'Goblin', x: 2, y: 0, statblock: sb('Goblin') }),
  );
  room.state.sheets.push({ ...blankSheetForTests('p', 'Kael') } as CharacterSheet);
  return room;
}
const [T0, T1, GOB] = [0, 1, 2];
const tk = (room: Room, i: number) => room.state.tokens[i];

describe('token names follow what is assigned to them', () => {
  it('linking a sheet renames the token; a sheet rename follows only while the token matches', () => {
    const room = setup();
    const sheet = room.state.sheets[0];
    room.apply(pl, { t: 'upsertSheet', sheet: { ...sheet, tokenId: tk(room, T0).id }, base: sheet } as never);
    expect(tk(room, T0).label).toBe('Kael');
    const s1 = room.state.sheets[0];
    room.apply(pl, { t: 'upsertSheet', sheet: { ...s1, name: 'Kael Vane' }, base: s1 } as never);
    expect(tk(room, T0).label).toBe('Kael Vane');
    room.apply(dm, { t: 'updateToken', id: tk(room, T0).id, patch: { label: 'Bóng đen' } } as never);
    const s2 = room.state.sheets[0];
    room.apply(pl, { t: 'upsertSheet', sheet: { ...s2, name: 'Kael' }, base: s2 } as never);
    expect(tk(room, T0).label).toBe('Bóng đen'); // a custom label the DM gave stays
  });

  it('a stat block put on a token renames it after the creature, numbered beside namesakes', () => {
    const room = setup();
    room.apply(dm, { t: 'updateToken', id: tk(room, T1).id, patch: { statblock: sb('Goblin') } } as never);
    expect(tk(room, T1).label).toBe('Goblin 2');
    expect(tk(room, GOB).label).toBe('Goblin 1');
    // re-syncing the same creature keeps the number; an explicit label wins
    room.apply(dm, { t: 'updateToken', id: tk(room, T1).id, patch: { statblock: sb('Goblin') } } as never);
    expect(tk(room, T1).label).toBe('Goblin 2');
    room.apply(dm, { t: 'updateToken', id: tk(room, T1).id, patch: { statblock: sb('Orc'), label: 'Gork' } } as never);
    expect(tk(room, T1).label).toBe('Gork');
  });
});
