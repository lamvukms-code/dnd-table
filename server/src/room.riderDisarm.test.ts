import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerSpeciesDefs, type CharacterSheet, type ClientAction, type Participant, type SpeciesDef, type Token } from '@dnd-table/shared';
import { Room } from './room.js';

// An invented species with one armed rider (no setting content).
const shot: SpeciesDef = {
  id: 'shot', name: 'Shot', speed: 30,
  features: [{ id: 'sh', name: 'Shot', description: '', passive: { riders: [{ label: 'Burst', dice: '1d8', type: 'random:fire|cold', scope: 'ranged', armed: true }] } }],
};
const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const tok = (id: string, x: number, ac: number): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 200, maxHp: 200, armorClass: ac, effects: [] }) as unknown as Token;

function setup() {
  registerSpeciesDefs([shot]);
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-disarm-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(tok('hero', 0, 10), tok('foe', 2, 10));
  const sheet = {
    id: 'sh', ownerId: 'dm', name: 'Hero', className: 'Fighter', level: 3, proficiencyBonus: 2, classes: [{ name: 'Fighter', level: 3 }],
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saveProficiencies: [], skillProficiencies: [], skillExpertise: [],
    maxHp: 40, currentHp: 40, tempHp: 0, armorClass: 10, speed: 30, initiativeMisc: 0, actions: [], resources: [],
    damageRiders: [{ id: 'sm', name: 'Smite', dice: '2d8', type: 'radiant', enabled: true, once: true }],
    spellSlots: [], spells: [], feats: [], features: [], inventory: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '',
    tokenId: 'hero', species: 'Shot', featureRidersArmed: ['sp:sh#0'],
  } as unknown as CharacterSheet;
  room.state.sheets.push(sheet);
  return { room, sheet };
}
const shoot = (notation: string, labels: string[]): ClientAction => ({
  t: 'attack', label: 'Bow', attackNotation: notation, targetTokenId: 'foe', attackerTokenId: 'hero', attackerSheetId: 'sh',
  attackRange: 'ranged', attackKind: 'weapon',
  damageParts: [{ dice: '1', type: 'piercing' }, ...labels.map((l) => ({ dice: '1', type: 'fire', label: l }))],
});

// a fixed d20 of 11: no natural 1 / 20 to turn a ±100 roll around
beforeEach(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterEach(() => {
  registerSpeciesDefs([]);
  vi.restoreAllMocks();
});

describe('armed riders on a targeted attack', () => {
  it('a hit carrying the rider disarms it (its type was rolled: "Burst (fire)"), and spends a one-shot sheet rider', () => {
    const { room, sheet } = setup();
    expect(room.apply(dm, shoot('1d20+100', ['Burst (fire)', 'Smite']))).toBeNull();
    expect(sheet.featureRidersArmed).toEqual([]);
    expect(sheet.damageRiders[0].enabled).toBe(false);
  });

  it('a miss keeps them armed', () => {
    const { room, sheet } = setup();
    expect(room.apply(dm, shoot('1d20-100', ['Burst (fire)', 'Smite']))).toBeNull();
    expect(sheet.featureRidersArmed).toEqual(['sp:sh#0']);
    expect(sheet.damageRiders[0].enabled).toBe(true);
  });

  it('a hit that did not carry them (another weapon) leaves them armed', () => {
    const { room, sheet } = setup();
    expect(room.apply(dm, shoot('1d20+100', []))).toBeNull();
    expect(sheet.featureRidersArmed).toEqual(['sp:sh#0']);
    expect(sheet.damageRiders[0].enabled).toBe(true);
  });
});
