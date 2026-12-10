import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerSpeciesDefs, type CharacterSheet, type Participant, type SpeciesDef, type Token } from '@dnd-table/shared';
import { Room } from './room.js';

// An invented species whose form costs HP at the end of each turn, growing by 1 (no setting content).
const eyed: SpeciesDef = {
  id: 'eyed', name: 'Eyed', speed: 30,
  features: [{ id: 'eye', name: 'Eye', description: '', actions: [{ label: 'Eye', kind: 'form', form: 'Eye' }], passive: { whileForm: 'Eye', turnEndHpLoss: { dice: '3', growBy: 1 } } }],
};
const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const tok = (id: string): Token =>
  ({ id, label: id, x: 0, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 40, maxHp: 40, armorClass: 10, effects: [] }) as unknown as Token;

function setup(form: string | null, species = 'Eyed') {
  registerSpeciesDefs([eyed]);
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-form-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(tok('hero'), tok('foe'));
  const sheet = {
    id: 'sh', ownerId: 'p', name: 'Hero', className: 'Fighter', level: 3, proficiencyBonus: 2, classes: [{ name: 'Fighter', level: 3 }],
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saveProficiencies: [], skillProficiencies: [], skillExpertise: [],
    maxHp: 40, currentHp: 40, tempHp: 5, armorClass: 10, speed: 30, initiativeMisc: 0, actions: [], damageRiders: [], resources: [],
    spellSlots: [], spells: [], feats: [], features: [], inventory: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '',
    tokenId: 'hero', species, activeForm: form,
  } as unknown as CharacterSheet;
  room.state.sheets.push(sheet);
  room.state.initiative = {
    entries: [
      { id: 'e1', tokenId: 'hero', name: 'Hero', initiative: 20, isActive: true },
      { id: 'e2', tokenId: 'foe', name: 'foe', initiative: 10, isActive: false },
    ],
    round: 1, turnIndex: 0, running: true,
  } as unknown as typeof room.state.initiative;
  return { room, sheet };
}
// hero ends its turn, then foe ends its turn (back to hero)
const heroTurn = (room: Room) => {
  expect(room.apply(dm, { t: 'initNext' })).toBeNull();
  expect(room.apply(dm, { t: 'initNext' })).toBeNull();
};

afterEach(() => registerSpeciesDefs([]));

describe('HP cost of a form at the end of each turn', () => {
  it('costs 3, then 4, then 5; temp HP does not soak it', () => {
    const { room, sheet } = setup('Eye');
    heroTurn(room);
    expect(sheet.currentHp).toBe(37);
    expect(sheet.tempHp).toBe(5);
    heroTurn(room);
    expect(sheet.currentHp).toBe(33);
    heroTurn(room);
    expect(sheet.currentHp).toBe(28);
  });

  it('no form, or another species: no cost', () => {
    const a = setup(null);
    heroTurn(a.room);
    expect(a.sheet.currentHp).toBe(40);
    const b = setup('Eye', 'Other');
    heroTurn(b.room);
    expect(b.sheet.currentHp).toBe(40);
  });

  it('closing and reopening starts the count again', () => {
    const { room, sheet } = setup('Eye');
    heroTurn(room);
    heroTurn(room); // 3 + 4
    sheet.activeForm = null;
    heroTurn(room); // closed: nothing, count cleared
    sheet.activeForm = 'Eye';
    heroTurn(room); // 3 again
    expect(sheet.currentHp).toBe(40 - 3 - 4 - 3);
  });

  it('a character at 0 HP drops out of the form', () => {
    const { room, sheet } = setup('Eye');
    sheet.currentHp = 0;
    heroTurn(room);
    expect(sheet.activeForm).toBeNull();
  });
});
