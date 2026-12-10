import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant, Token, TokenStatblock } from '@dnd-table/shared';
import { Room } from './room.js';

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const player: Participant = { id: 'p1', name: 'An', role: 'player', connected: true } as Participant;
const abil = { str: 18, dex: 12, con: 14, int: 10, wis: 10, cha: 10 };
const sb = (name: string) => ({ name, abilities: abil, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] }) as unknown as TokenStatblock;
const tok = (id: string, x: number, statblock?: TokenStatblock, y = 0): Token =>
  ({ id, label: id, x, y, size: 'medium', color: '#fff', hidden: false, currentHp: 100, maxHp: 100, armorClass: 10, statblock, effects: [] }) as unknown as Token;
function pc(id: string, extra: Partial<CharacterSheet> = {}): CharacterSheet {
  return {
    id, ownerId: player.id, name: id, className: 'Fighter', level: 5, classes: [{ name: 'Fighter', level: 5 }],
    abilities: { ...abil }, proficiencyBonus: 3, saveProficiencies: [], skillProficiencies: [], skillExpertise: [],
    currentHp: 40, maxHp: 40, tempHp: 0, speed: 30, acOverride: 10, inventory: [], actions: [], damageRiders: [], resources: [],
    spellSlots: [], spells: [], features: [], feats: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '', tokenId: id,
    ...extra,
  } as unknown as CharacterSheet;
}
function setup(tokens: Token[], sheets: CharacterSheet[] = []) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-weak-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(...tokens);
  room.state.sheets.push(...sheets);
  room.state.participants.push(player);
  return room;
}
const T = (room: Room, id: string) => room.state.tokens.find((t) => t.id === id)!;
const ext = (total: number, nat: number, dmg: number) => ({ attack: { total, faces: [nat], d20Natural: nat, source: 'dddice' as const }, crit: false, partTotals: [{ total: dmg, faces: [] }] });
const weak = { id: 'w', name: 'Suy yếu', weakened: true };

beforeEach(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

describe('weakened attackers', () => {
  it('a monster: its STR bonus comes off the rolled damage', () => {
    const room = setup([{ ...tok('orc', 1, sb('Orc')), effects: [weak] } as Token, tok('goblin', 0, sb('Goblin'))]);
    room.apply(dm, { t: 'attack', label: 'orc → goblin', attackNotation: '1d20+6', damageParts: [{ dice: '1d12+4', type: 'slashing' }], targetTokenId: 'goblin', attackerTokenId: 'orc', attackRange: 'melee', external: ext(20, 14, 10) } as never);
    expect(T(room, 'goblin').currentHp).toBe(94); // 10 − 4
  });
  it('a character: the sheet-given modifier comes off, also on a damage-only roll', () => {
    const room = setup([{ ...tok('me', 0), effects: [weak] } as Token, tok('orc', 1, sb('Orc'))], [pc('me')]);
    room.apply(player, { t: 'attack', label: 'me → orc', attackNotation: '1d20+7', damageParts: [{ dice: '1d8+4', type: 'slashing', abilityBonus: 4 }], targetTokenId: 'orc', attackerTokenId: 'me', attackerSheetId: 'me', attackRange: 'melee', external: ext(20, 13, 9) } as never);
    expect(T(room, 'orc').currentHp).toBe(95); // 9 − 4
    room.apply(player, { t: 'damage', label: 'me dmg', damageParts: [{ dice: '1d8+4', type: 'slashing', abilityBonus: 4 }], targetTokenId: 'orc', attackerSheetId: 'me', attackerTokenId: 'me', external: [{ total: 8, faces: [4] }] } as never);
    expect(T(room, 'orc').currentHp).toBe(91); // 8 − 4
  });
  it('not weakened: full damage', () => {
    const room = setup([tok('orc', 1, sb('Orc')), tok('goblin', 0, sb('Goblin'))]);
    room.apply(dm, { t: 'attack', label: 'orc → goblin', attackNotation: '1d20+6', damageParts: [{ dice: '1d12+4', type: 'slashing' }], targetTokenId: 'goblin', attackerTokenId: 'orc', attackRange: 'melee', external: ext(20, 14, 10) } as never);
    expect(T(room, 'goblin').currentHp).toBe(90);
  });
});

describe('lingering areas of any shape', () => {
  const line = { spec: { shape: 'line', size: 30, width: 5 }, anchor: 'self', origin: { x: 0.5, y: 0.5 }, aim: { x: 10, y: 0.5 }, span: 1 } as const;
  it('a wall: enemies stepping in burn (no save, through resistance), allies and the source do not', () => {
    const foe = { ...tok('foe', 3, sb('Foe'), 3), defenses: { resistances: ['fire'], immunities: [], vulnerabilities: [] } } as unknown as Token;
    const room = setup([tok('me', 0), tok('pal', 2, undefined, 3), foe], [pc('me'), pc('pal')]);
    room.apply(player, { t: 'addHazard', hazard: { label: 'Wall', cx: 0.5, cy: 0.5, radiusFt: 30, save: 'dex', dc: 0, dice: '8', type: 'fire', noSave: true, ignoreResist: true, spare: 'allies', area: line, sourceTokenId: 'me', sourceSheetId: 'me' } } as never);
    room.apply(dm, { t: 'updateToken', id: 'foe', patch: { x: 3, y: 0 } } as never);
    expect(T(room, 'foe').currentHp).toBe(92);
    room.apply(dm, { t: 'updateToken', id: 'pal', patch: { x: 2, y: 0 } } as never);
    expect(room.state.sheets[1].currentHp).toBe(40);
  });
  it('darkness: creatures inside are blinded, not the source; leaving or the end of the area clears it', () => {
    const room = setup([tok('me', 0), tok('foe', 1, sb('Foe'))], [pc('me')]);
    room.apply(player, { t: 'addHazard', hazard: { label: 'Dark', cx: 0.5, cy: 0.5, radiusFt: 10, save: 'dex', dc: 0, dice: '', type: '', noSave: true, spare: 'source', blindInside: true, area: { spec: { shape: 'emanation', size: 10 }, anchor: 'self', origin: { x: 0.5, y: 0.5 }, aim: { x: 0.5, y: 0.5 }, span: 1 }, sourceTokenId: 'me' } } as never);
    expect(T(room, 'foe').effects?.some((e) => e.condition === 'blinded')).toBe(true);
    expect(T(room, 'me').effects?.some((e) => e.condition === 'blinded')).toBeFalsy();
    room.apply(dm, { t: 'updateToken', id: 'foe', patch: { x: 8, y: 0 } } as never);
    expect(T(room, 'foe').effects?.some((e) => e.condition === 'blinded')).toBe(false);
    room.apply(dm, { t: 'updateToken', id: 'foe', patch: { x: 1, y: 0 } } as never);
    expect(T(room, 'foe').effects?.some((e) => e.condition === 'blinded')).toBe(true);
    room.apply(dm, { t: 'removeHazard', id: room.state.hazards![0].id } as never);
    expect(T(room, 'foe').effects?.some((e) => e.condition === 'blinded')).toBe(false);
  });
  it('an area lasting rounds outlives the start of its source\'s turn; a plain one does not', () => {
    const room = setup([tok('me', 0), tok('foe', 5, sb('Foe'))], [pc('me')]);
    room.state.initiative.round = 2;
    const base = { cx: 0.5, cy: 0.5, radiusFt: 10, save: 'dex', dc: 0, dice: '', type: '', noSave: true, blindInside: true, sourceTokenId: 'me' };
    room.apply(player, { t: 'addHazard', hazard: { ...base, label: 'Long', untilRound: 12 } } as never);
    room.apply(player, { t: 'addHazard', hazard: { ...base, label: 'Short' } } as never);
    (room as unknown as { processTurnEffects(t: Token, p: string): void }).processTurnEffects(T(room, 'me'), 'start-of-turn');
    expect(room.state.hazards!.map((h) => h.label)).toEqual(['Long']);
    room.state.initiative.round = 12;
    (room as unknown as { processTurnEffects(t: Token, p: string): void }).processTurnEffects(T(room, 'me'), 'start-of-turn');
    expect(room.state.hazards).toEqual([]);
  });
});
