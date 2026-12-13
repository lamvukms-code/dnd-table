import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant } from '@dnd-table/shared';
import { Room } from './room.js';

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const player: Participant = { id: 'p1', name: 'An', role: 'player', connected: true } as Participant;

function sheet(): CharacterSheet {
  return {
    id: 'pc', ownerId: player.id, name: 'Pc', className: 'Fighter', level: 3, classes: [{ name: 'Fighter', level: 3 }],
    abilities: { str: 14, dex: 14, con: 13, int: 7, wis: 12, cha: 10 }, proficiencyBonus: 2, saveProficiencies: [], skillProficiencies: [],
    skillExpertise: [], currentHp: 30, maxHp: 30, tempHp: 0, speed: 30, acOverride: null, inventory: [], actions: [], damageRiders: [],
    resources: [], spellSlots: [], spells: [], features: [], feats: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '',
  } as unknown as CharacterSheet;
}
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-dup-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, player);
  room.state.sheets.push(sheet());
  return room;
}
const pcsHere = (room: Room) => room.state.tokens.filter((t) => t.label === 'Pc');

describe('one token per character', () => {
  it('coming back to a scene re-links the token left there instead of placing a second one', () => {
    const room = setup();
    const a = room.state.activeSceneId;
    room.apply(player, { t: 'placeSheetToken', sheetId: 'pc', x: 1, y: 1 });
    const first = room.state.sheets[0].tokenId;
    room.apply(dm, { t: 'sceneCreate', name: 'B' });
    room.apply(player, { t: 'placeSheetToken', sheetId: 'pc', x: 2, y: 2 });
    expect(room.state.sheets[0].tokenId).not.toBe(first); // a token of its own on scene B
    room.apply(dm, { t: 'sceneActivate', id: a });
    expect(room.state.sheets[0].tokenId).toBe(first); // re-linked on arrival
    room.apply(player, { t: 'placeSheetToken', sheetId: 'pc', x: 4, y: 4 });
    expect(pcsHere(room)).toHaveLength(1);
    expect(pcsHere(room)[0]).toMatchObject({ id: first, x: 4, y: 4 });
  });

  it('control: two look-alikes on the scene are left alone (the DM sorts them out)', () => {
    const room = setup();
    room.apply(dm, { t: 'addToken', token: { label: 'Pc', x: 1, y: 1, color: '#123' } });
    room.apply(dm, { t: 'addToken', token: { label: 'Pc', x: 2, y: 1, color: '#123' } });
    room.apply(player, { t: 'placeSheetToken', sheetId: 'pc', x: 5, y: 5 });
    expect(pcsHere(room)).toHaveLength(3);
  });

  it('a linked character token cannot be copied; a plain token can', () => {
    const room = setup();
    room.apply(player, { t: 'placeSheetToken', sheetId: 'pc', x: 1, y: 1 });
    expect(room.apply(dm, { t: 'copyToken', id: room.state.sheets[0].tokenId!, x: 2, y: 2 })).toBeTruthy();
    expect(pcsHere(room)).toHaveLength(1);
    room.apply(dm, { t: 'addToken', token: { label: 'Crate', x: 3, y: 3, color: '#123' } });
    room.apply(dm, { t: 'copyToken', id: room.state.tokens.find((t) => t.label === 'Crate')!.id, x: 4, y: 4 });
    expect(room.state.tokens.filter((t) => t.label === 'Crate')).toHaveLength(2);
  });

  it("a character's look in the token tray places the character itself, only for its owner or the DM", () => {
    const room = setup();
    room.apply(player, { t: 'addToken', token: { label: 'Pc', x: 1, y: 1, color: '#123', imageUrl: '/uploads/pc.webp' } });
    const tk = room.state.tokens[0];
    room.apply(player, { t: 'upsertSheet', sheet: { ...room.state.sheets[0], tokenId: tk.id } });
    const entry = room.state.tokenLibrary![0];
    room.apply(player, { t: 'tokenLibPlace', id: entry.id, x: 6, y: 6 });
    expect(pcsHere(room)).toHaveLength(1);
    expect(pcsHere(room)[0]).toMatchObject({ id: tk.id, x: 6, y: 6 });
    const other: Participant = { id: 'p2', name: 'B', role: 'player', connected: true } as Participant;
    room.state.participants.push(other);
    expect(room.apply(other, { t: 'tokenLibPlace', id: entry.id, x: 7, y: 7 })).toBeTruthy();
    expect(pcsHere(room)).toHaveLength(1);
  });
});
