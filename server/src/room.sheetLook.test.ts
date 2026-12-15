import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant } from '@dnd-table/shared';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const an = { id: 'p1', name: 'An', role: 'player', connected: true } as Participant;
const bo = { id: 'p2', name: 'Bo', role: 'player', connected: true } as Participant;

function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-look-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, an, bo);
  room.state.sheets.push({
    id: 'pc', ownerId: an.id, name: 'Kael', className: 'Fighter', level: 1, abilities: { str: 14, dex: 12, con: 13, int: 7, wis: 12, cha: 10 },
    proficiencyBonus: 2, saveProficiencies: [], skillProficiencies: [], skillExpertise: [], currentHp: 12, maxHp: 12, tempHp: 0, speed: 30, acOverride: null,
    inventory: [], actions: [], damageRiders: [], resources: [], spellSlots: [], spells: [], features: [], feats: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '',
  } as unknown as CharacterSheet);
  const art = (who: Participant, label: string, imageUrl: string) => {
    room.apply(who, { t: 'addToken', token: { label, x: 0, y: 0, color: '#123', imageUrl } });
    return room.state.tokenLibrary!.find((e) => e.imageUrl === imageUrl)!.id;
  };
  const mine = () => room.state.tokens.find((t) => t.id === room.state.sheets[0].tokenId);
  return { room, art, mine };
}

describe('a character’s token art is chosen on the sheet', () => {
  it('library art picked before there is a token is on the token when it is placed', () => {
    const { room, art, mine } = setup();
    const id = art(an, 'Wolf', '/uploads/w.webp');
    expect(room.apply(an, { t: 'setSheetLook', sheetId: 'pc', libId: id })).toBeNull();
    room.apply(an, { t: 'placeSheetToken', sheetId: 'pc', x: 3, y: 3 });
    expect(mine()).toMatchObject({ label: 'Kael', imageUrl: '/uploads/w.webp', controllerId: an.id });
    expect(room.state.tokenLibrary!.find((e) => e.id === id)!.label).toBe('Wolf');
  });

  it('changes the token already on the map, and “no picture” clears it', () => {
    const { room, mine } = setup();
    room.apply(an, { t: 'placeSheetToken', sheetId: 'pc', x: 3, y: 3 });
    expect(mine()!.imageUrl).toBeUndefined();
    room.apply(an, { t: 'setSheetLook', sheetId: 'pc', imageUrl: '/uploads/new.webp' });
    expect(mine()!.imageUrl).toBe('/uploads/new.webp');
    expect(room.state.tokenLibrary!.map((e) => [e.label, e.ownerId])).toEqual([['Kael', an.id]]); // kept for reuse
    room.apply(an, { t: 'setSheetLook', sheetId: 'pc' });
    expect(mine()!.imageUrl).toBeUndefined();
    expect(room.state.sheets[0].tokenLook?.imageUrl).toBeUndefined();
  });

  it('refuses another player, DM-only art and a malformed address', () => {
    const { room, art } = setup();
    const secret = art(dm, 'Villain', '/uploads/v.webp');
    expect(room.apply(bo, { t: 'setSheetLook', sheetId: 'pc', imageUrl: '/uploads/x.webp' })).toBeTruthy();
    expect(room.apply(an, { t: 'setSheetLook', sheetId: 'pc', libId: secret })).toBeTruthy();
    expect(room.apply(an, { t: 'setSheetLook', sheetId: 'pc', imageUrl: '/a.png); color: red' })).toBeTruthy();
    expect(room.state.sheets[0].tokenLook?.imageUrl).toBeUndefined();
    expect(room.apply(dm, { t: 'setSheetLook', sheetId: 'pc', libId: secret })).toBeNull();
  });

  it('linking a plain token dresses it in the character’s art instead of wiping it; a token with art keeps its own', () => {
    const { room, mine } = setup();
    room.apply(an, { t: 'setSheetLook', sheetId: 'pc', imageUrl: '/uploads/k.webp' });
    const link = (label: string, imageUrl?: string) => {
      room.apply(an, { t: 'addToken', token: { label, x: 5, y: 5, color: '#123', imageUrl } });
      const tk = room.state.tokens.at(-1)!;
      room.apply(an, { t: 'upsertSheet', sheet: { ...room.state.sheets[0], tokenId: tk.id } });
    };
    link('Plain');
    expect(mine()!.imageUrl).toBe('/uploads/k.webp');
    expect(room.state.sheets[0].tokenLook?.imageUrl).toBe('/uploads/k.webp');
    link('Dressed', '/uploads/d.webp');
    expect(mine()!.imageUrl).toBe('/uploads/d.webp');
  });

  it('a fresh sheet without art takes the library picture saved under its name', () => {
    const { room, art, mine } = setup();
    art(an, 'kael ', '/uploads/old.webp');
    room.state.tokens.length = 0; // the old token is gone, only the library remembers it
    room.apply(an, { t: 'placeSheetToken', sheetId: 'pc', x: 1, y: 1 });
    expect(mine()!.imageUrl).toBe('/uploads/old.webp');
  });
});
