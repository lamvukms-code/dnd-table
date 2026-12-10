import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { createToken } from './factory.js';
import { Room } from './room.js';

const pl = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;
const other = { id: 'q', name: 'Q', role: 'player', connected: true } as Participant;
function setup(targetTemp: number) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-steal-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(pl, other);
  const me = createToken({ label: 'Thief', x: 0, y: 0, controllerId: 'p' });
  const foe = createToken({ label: 'Foe', x: 1, y: 0 });
  foe.tempHp = targetTemp;
  room.state.tokens.push(me, foe);
  room.state.sheets.push({ ...blankSheetForTests('p', 'Thief'), tokenId: me.id, tempHp: 2 } as CharacterSheet);
  return { room, foe, sheet: room.state.sheets[0] };
}

describe('steal temporary HP', () => {
  it('takes all the target temp HP and gains it up to the cap', () => {
    const { room, foe, sheet } = setup(9);
    const err = room.apply(pl, { t: 'stealTempHp', targetTokenId: foe.id, sheetId: sheet.id, cap: 6, label: 'x' } as never);
    expect(err).toBeFalsy();
    expect(foe.tempHp).toBe(0);
    expect(room.state.sheets[0].tempHp).toBe(6);
  });
  it('temp HP do not stack: a smaller haul keeps the bigger pool', () => {
    const { room, foe, sheet } = setup(1);
    room.apply(pl, { t: 'stealTempHp', targetTokenId: foe.id, sheetId: sheet.id, cap: 6, label: 'x' } as never);
    expect(foe.tempHp).toBe(0);
    expect(room.state.sheets[0].tempHp).toBe(2);
  });
  it('only the sheet owner (or DM) can do it', () => {
    const { room, foe, sheet } = setup(9);
    expect(room.apply(other, { t: 'stealTempHp', targetTokenId: foe.id, sheetId: sheet.id, cap: 6, label: 'x' } as never)).toBeTruthy();
    expect(foe.tempHp).toBe(9);
  });
});
