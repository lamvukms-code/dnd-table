import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inventoryItemsFromPreset, type CharacterSheet, type EquipmentPreset, type Participant } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-trick-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, pl);
  room.state.sheets.push({ ...blankSheetForTests('p', 'Hero'), featurePicks: { shots: ['A', 'B'] } } as CharacterSheet);
  return room;
}
const save = (room: Room, who: Participant, patch: Partial<CharacterSheet>) =>
  room.apply(who, { t: 'upsertSheet', sheet: { ...room.state.sheets[0], ...patch } } as never);

describe('player saves: learned options and trick weapon forms (server)', () => {
  it('a player cannot unlearn an option (untick, swap); the DM can', () => {
    const room = setup();
    save(room, pl, { featurePicks: { shots: ['B'] } });
    expect(room.state.sheets[0].featurePicks).toEqual({ shots: ['A', 'B'] });
    save(room, pl, { featurePicks: { shots: ['B', 'C'] } }); // swap A for C
    expect(room.state.sheets[0].featurePicks).toEqual({ shots: ['A', 'B', 'C'] });
    save(room, dm, { featurePicks: { shots: ['C'] } });
    expect(room.state.sheets[0].featurePicks).toEqual({ shots: ['C'] });
  });

  it('a save with both forms of a trick weapon in hand keeps only the current form', () => {
    const room = setup();
    const preset: EquipmentPreset = {
      id: 't', name: 'Fold', type: 'weapon',
      trick: { forms: [{ label: 'A', parts: [{ name: 'Dagger', damage: '1d4' }] }, { label: 'B', parts: [{ name: 'Spear', damage: '1d6' }] }] },
    };
    let n = 0;
    const items = inventoryItemsFromPreset(preset, () => `x${++n}`).map((i) => ({ ...i, equipped: true }));
    save(room, pl, { inventory: items, trickForms: { [items[0].trick!.group]: 1 } });
    const inv = room.state.sheets[0].inventory;
    expect(inv.filter((i) => i.equipped).map((i) => i.name)).toEqual(['Fold: Spear']);
  });
});
