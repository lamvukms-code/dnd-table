import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyLongRest, DOWNED_EFFECT_NAME, registerInvocationDefs, WARLOCK_INVOCATIONS_DRAFT } from '@dnd-table/shared';
import type { CharacterSheet, ClientAction, Participant, Token, TokenStatblock } from '@dnd-table/shared';
import { Room } from './room.js';

// Invented features (no setting content), attached by name like invocations.
const before = WARLOCK_INVOCATIONS_DRAFT.length;
registerInvocationDefs([
  { id: 't-doom', name: 'Test Doom', guidance: '', passive: { maxHpDrain: { actionLabel: 'Eye Beam' } } },
  { id: 't-stand', name: 'Test Stand', guidance: '', passive: { stayUpAtZero: true } },
]);
afterAll(() => WARLOCK_INVOCATIONS_DRAFT.splice(before));

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const abil = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const sb = (name: string) => ({ name, abilities: abil, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] }) as unknown as TokenStatblock;
const tok = (id: string, x: number, statblock?: TokenStatblock): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 100, maxHp: 100, armorClass: 10, statblock, effects: [] }) as unknown as Token;
const pc = (id: string, features: string[], hp = 40): CharacterSheet =>
  ({
    id, ownerId: 'p', name: id, className: 'Warlock', level: 7, classes: [{ name: 'Warlock', level: 7 }], abilities: abil, proficiencyBonus: 3,
    currentHp: hp, maxHp: 40, tempHp: 0, inventory: [], actions: [], damageRiders: [], feats: [], resources: [], spellSlots: [],
    features: features.map((name, i) => ({ id: `f${i}`, name, source: 'Test', description: '' })), tokenId: id,
  }) as unknown as CharacterSheet;
function setup(tokens: Token[], sheets: CharacterSheet[]) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-g3-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(...tokens);
  room.state.sheets.push(...sheets);
  room.state.initiative = { entries: tokens.map((t, i) => ({ id: `e${i}`, name: t.id, initiative: 20 - i, tokenId: t.id, isActive: false, hasGone: false })), round: 1, turnIndex: 0, running: false };
  room.apply(dm, { t: 'initStart' });
  return room;
}
const atk = (label: string, from: string, to: string, dmg = '10', sheetId?: string): ClientAction => ({
  t: 'attack', label, attackNotation: '1d20+100', damageParts: [{ dice: dmg, type: 'necrotic' }], targetTokenId: to, attackerTokenId: from, attackerSheetId: sheetId, attackRange: 'ranged', attackKind: 'spell',
});
const T = (room: Room, id: string) => room.state.tokens.find((t) => t.id === id)!;
const S = (room: Room, id: string) => room.state.sheets.find((s) => s.id === id)!;

beforeEach(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

describe('group-3 feature mechanics', () => {
  it("a draining beam lowers a monster's HP maximum once per turn; another button doesn't", () => {
    const room = setup([tok('wl', 0), tok('m', 3, sb('M'))], [pc('wl', ['Test Doom'])]);
    room.apply(dm, atk('wl · Eye Beam (tia 1/2) → m', 'wl', 'm', '10', 'wl'));
    expect(T(room, 'm').maxHp).toBe(90);
    expect(T(room, 'm').currentHp).toBe(90);
    room.apply(dm, atk('wl · Eye Beam (tia 2/2) → m', 'wl', 'm', '10', 'wl'));
    expect(T(room, 'm').maxHp).toBe(90); // once per turn
    expect(T(room, 'm').currentHp).toBe(80);
    room.apply(dm, { t: 'initNext' });
    room.apply(dm, { t: 'initNext' });
    room.apply(dm, atk('wl · Sword → m', 'wl', 'm', '10', 'wl'));
    expect(T(room, 'm').maxHp).toBe(90); // not the named button
    room.apply(dm, atk('wl · Eye Beam → m', 'wl', 'm', '10', 'wl'));
    expect(T(room, 'm').maxHp).toBe(80);
  });

  it('control: without the feature the beam leaves the HP maximum alone', () => {
    const room = setup([tok('wl', 0), tok('m', 3, sb('M'))], [pc('wl', [])]);
    room.apply(dm, atk('wl · Eye Beam → m', 'wl', 'm', '10', 'wl'));
    expect(T(room, 'm').maxHp).toBe(100);
  });

  it('a character that stays up at 0 HP is not knocked out; hits there fail one death save a round; its turns add locked exhaustion', () => {
    const room = setup([tok('m', 3, sb('M')), tok('pa', 0), tok('pb', 1)], [pc('pa', ['Test Stand'], 5), pc('pb', [], 5)]);
    room.apply(dm, atk('m → pa', 'm', 'pa'));
    room.apply(dm, atk('m → pb', 'm', 'pb'));
    expect(S(room, 'pa').currentHp).toBe(0);
    expect(T(room, 'pa').effects!.some((e) => e.name === DOWNED_EFFECT_NAME)).toBe(false);
    expect(T(room, 'pb').effects!.some((e) => e.name === DOWNED_EFFECT_NAME)).toBe(true); // control
    room.apply(dm, atk('m → pa', 'm', 'pa'));
    room.apply(dm, atk('m → pa', 'm', 'pa'));
    expect(S(room, 'pa').deathSaves?.fail).toBe(1); // twice in round 1 → one failure
    room.apply(dm, atk('m → pb', 'm', 'pb'));
    room.apply(dm, atk('m → pb', 'm', 'pb'));
    expect(S(room, 'pb').deathSaves?.fail).toBe(2); // control: every hit
    room.apply(dm, { t: 'initNext' }); // pa's turn
    expect(S(room, 'pa').exhaustion).toBe(1);
    expect(S(room, 'pa').exhaustionLocked).toBe(1);
    room.apply(dm, { t: 'initNext' }); // pb's turn: no exhaustion for the control
    expect(S(room, 'pb').exhaustion ?? 0).toBe(0);
    const rested = applyLongRest({ ...S(room, 'pa'), exhaustion: 3 });
    expect(rested.exhaustion).toBe(2);
    expect(applyLongRest({ ...S(room, 'pa'), exhaustion: 1 }).exhaustion).toBe(1); // the locked level stays
  });
});
