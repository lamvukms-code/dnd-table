import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-picks-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, pl);
  room.state.sheets.push({ ...blankSheetForTests('p', 'Hero'), featurePicks: { shots: ['A', 'B'] } } as CharacterSheet);
  return room;
}
const save = (room: Room, who: Participant, patch: Partial<CharacterSheet>) =>
  room.apply(who, { t: 'upsertSheet', sheet: { ...room.state.sheets[0], ...patch } } as never);

describe('player saves: learned options (server)', () => {
  it('a player cannot unlearn an option (untick, swap); the DM can', () => {
    const room = setup();
    save(room, pl, { featurePicks: { shots: ['B'] } });
    expect(room.state.sheets[0].featurePicks).toEqual({ shots: ['A', 'B'] });
    save(room, pl, { featurePicks: { shots: ['B', 'C'] } }); // swap A for C
    expect(room.state.sheets[0].featurePicks).toEqual({ shots: ['A', 'B', 'C'] });
    save(room, dm, { featurePicks: { shots: ['C'] } });
    expect(room.state.sheets[0].featurePicks).toEqual({ shots: ['C'] });
  });
});
