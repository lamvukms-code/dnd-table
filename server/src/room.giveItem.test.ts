import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, InventoryItem, Participant } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const p1 = { id: 'p1', name: 'P1', role: 'player', connected: true } as Participant;
const p2 = { id: 'p2', name: 'P2', role: 'player', connected: true } as Participant;
const item = (o: Partial<InventoryItem>) =>
  ({ id: 'it', name: 'Potion of Healing', type: 'consumable', quantity: 3, weight: 0.5, equipped: true, attuned: true, notes: '', ...o }) as InventoryItem;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-give-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, p1, p2);
  room.state.sheets.push(
    { ...blankSheetForTests('p1', 'Kael'), id: 'a', inventory: [item({})] } as CharacterSheet,
    { ...blankSheetForTests('p2', 'Mira'), id: 'b', inventory: [] } as CharacterSheet,
  );
  return room;
}
const inv = (room: Room, id: string) => room.state.sheets.find((s) => s.id === id)!.inventory;

describe('giveItem', () => {
  it('splits a stack: one goes over unequipped / unattuned, the rest stays', () => {
    const room = setup();
    expect(room.apply(p1, { t: 'giveItem', fromSheetId: 'a', itemId: 'it', toSheetId: 'b', quantity: 1 } as never)).toBeNull();
    expect(inv(room, 'a')[0].quantity).toBe(2);
    expect(inv(room, 'b')).toHaveLength(1);
    expect(inv(room, 'b')[0]).toMatchObject({ name: 'Potion of Healing', quantity: 1, equipped: false, attuned: false });
    expect(inv(room, 'b')[0].id).not.toBe('it');
  });

  it('the whole stack moves when no quantity is given', () => {
    const room = setup();
    room.apply(p1, { t: 'giveItem', fromSheetId: 'a', itemId: 'it', toSheetId: 'b' } as never);
    expect(inv(room, 'a')).toHaveLength(0);
    expect(inv(room, 'b')[0].quantity).toBe(3);
  });

  it("only the giver's owner (or the DM) can hand it over", () => {
    const room = setup();
    expect(room.apply(p2, { t: 'giveItem', fromSheetId: 'a', itemId: 'it', toSheetId: 'b' } as never)).toBeTruthy();
    expect(inv(room, 'a')[0].quantity).toBe(3);
    expect(room.apply(dm, { t: 'giveItem', fromSheetId: 'a', itemId: 'it', toSheetId: 'b', quantity: 2 } as never)).toBeNull();
    expect(inv(room, 'b')[0].quantity).toBe(2);
  });
});

describe('rollInitiative keeps the sheet’s advantage / disadvantage', () => {
  it('rolls 2d20 keep-highest with advantage, keep-lowest with disadvantage', () => {
    const room = setup();
    room.apply(dm, { t: 'rollInitiative', name: 'Kael', mod: 3, rollMode: 'advantage' } as never);
    room.apply(dm, { t: 'rollInitiative', name: 'Mira', mod: 1, rollMode: 'disadvantage' } as never);
    room.apply(dm, { t: 'rollInitiative', name: 'Goblin', mod: 2 } as never);
    const log = room.state.rollLog.slice(-3);
    expect(log[0].result.notation).toBe('2d20kh1+3');
    expect(log[0].label).toContain('lợi thế');
    expect(log[1].result.notation).toBe('2d20kl1+1');
    expect(log[2].result.notation).toBe('1d20+2');
  });
});
