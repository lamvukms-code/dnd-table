import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'An', role: 'player', connected: true } as Participant;

function setup(dir = mkdtempSync(join(tmpdir(), 'room-lvfx-'))) {
  const room = new Room(join(dir, 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  return { room, dir };
}
const sheet = (name: string, extra: Partial<CharacterSheet> = {}) =>
  ({ ...blankSheetForTests('p', name), maxHp: 30, currentHp: 30, ...extra }) as CharacterSheet;

afterEach(() => vi.restoreAllMocks());

describe('level-up celebration record', () => {
  it('each claim adds one entry with the new level, class and HP gained', () => {
    const { room } = setup();
    room.state.sheets.push(sheet('Kael'));
    expect(room.apply(dm, { t: 'levelUpOpen' })).toBeNull();
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // d8 → 8, CON 13 → +1
    expect(room.apply(pl, { t: 'levelUp', sheetId: 'sheet-Kael' })).toBeNull();
    const fx = room.state.levelUpFx ?? [];
    expect(fx).toHaveLength(1);
    expect(fx[0]).toMatchObject({ sheetId: 'sheet-Kael', name: 'Kael', from: 4, to: 5, className: 'Monk', hpGain: 9, maxHp: 39 });
  });

  it('a refused claim (second claim in the same round) records nothing', () => {
    const { room } = setup();
    room.state.sheets.push(sheet('Kael'));
    room.apply(dm, { t: 'levelUpOpen' });
    room.apply(pl, { t: 'levelUp', sheetId: 'sheet-Kael' });
    expect(room.apply(pl, { t: 'levelUp', sheetId: 'sheet-Kael' })).toBeTruthy();
    expect(room.state.levelUpFx).toHaveLength(1);
  });

  it('keeps only the latest 8, and a restart clears them (no replay on reload)', () => {
    const { room, dir } = setup();
    for (let i = 0; i < 10; i++) room.state.sheets.push(sheet(`P${i}`));
    room.apply(dm, { t: 'levelUpOpen' });
    for (let i = 0; i < 10; i++) expect(room.apply(pl, { t: 'levelUp', sheetId: `sheet-P${i}` })).toBeNull();
    expect(room.state.levelUpFx?.map((f) => f.name)).toEqual(['P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9']);
    room.save();
    // control: the save really holds them, so an empty list after reload is the load step's doing
    expect(JSON.parse(readFileSync(join(dir, 'room.json'), 'utf8')).levelUpFx).toHaveLength(8);
    const again = setup(dir).room;
    expect(again.state.levelUpFx ?? []).toEqual([]);
  });
});
