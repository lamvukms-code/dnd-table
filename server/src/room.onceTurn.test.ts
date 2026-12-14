import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { featureRiders, registerInvocationDefs, usedThisTurn, WARLOCK_INVOCATIONS_DRAFT } from '@dnd-table/shared';
import type { CharacterSheet, ClientAction, Participant, Token } from '@dnd-table/shared';
import { Room } from './room.js';

// Invented features (no setting content).
const before = WARLOCK_INVOCATIONS_DRAFT.length;
registerInvocationDefs([
  { id: 't-once', name: 'Test Once', guidance: '', passive: { riders: [{ label: 'Spark', dice: '1d4', type: 'fire', scope: 'any', armed: true, oncePerTurn: true }] } },
  { id: 't-many', name: 'Test Many', guidance: '', passive: { riders: [{ label: 'Glow', dice: '1d4', type: 'radiant', scope: 'any', armed: true }] } },
]);
afterAll(() => WARLOCK_INVOCATIONS_DRAFT.splice(before));

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const abil = { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 };
const tok = (id: string, x: number): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 100, maxHp: 100, armorClass: 10, effects: [] }) as unknown as Token;
const pc = (id: string, features: string[]): CharacterSheet =>
  ({
    id, ownerId: 'p', name: id, className: 'Rogue', level: 3, classes: [{ name: 'Rogue', level: 3 }], abilities: abil, proficiencyBonus: 2,
    currentHp: 30, maxHp: 30, tempHp: 0, inventory: [], actions: [], damageRiders: [], feats: [], resources: [], spellSlots: [],
    features: features.map((name, i) => ({ id: `f${i}`, name, source: 'Test', description: '' })), tokenId: id,
  }) as unknown as CharacterSheet;
function setup(sheets: CharacterSheet[], tokens: Token[]) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-once-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(...tokens);
  room.state.sheets.push(...sheets);
  room.state.initiative = { entries: tokens.map((t, i) => ({ id: `e${i}`, name: t.id, initiative: 20 - i, tokenId: t.id, isActive: false, hasGone: false })), round: 1, turnIndex: 0, running: false };
  room.apply(dm, { t: 'initStart' });
  return room;
}
const hit = (parts: { dice: string; type: string; label?: string }[]): ClientAction =>
  ({ t: 'attack', label: 'r → m', attackNotation: '1d20+100', damageParts: [{ dice: '5', type: 'piercing' }, ...parts], targetTokenId: 'm', attackerTokenId: 'r', attackerSheetId: 'r', attackRange: 'melee' }) as ClientAction;
const S = (room: Room) => room.state.sheets.find((s) => s.id === 'r')!;
const T = (room: Room, id: string) => room.state.tokens.find((t) => t.id === id)!;

beforeEach(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

describe('once per turn, effects that end on attacking / moving', () => {
  it('Sneak Attack and a once-per-turn rider are locked for the rest of the turn once they land; the next turn frees them', () => {
    const room = setup([pc('r', ['Test Once', 'Test Many'])], [tok('r', 0), tok('m', 1)]);
    const [spark, glow] = featureRiders(S(room));
    Object.assign(S(room), { sneakAttackArmed: true, featureRidersArmed: [spark.id, glow.id] });
    room.apply(dm, hit([{ dice: '2d6', type: 'piercing', label: 'Sneak Attack' }, { dice: '1d4', type: 'fire', label: 'Spark' }, { dice: '1d4', type: 'radiant', label: 'Glow' }]));
    const init = room.state.initiative;
    expect(usedThisTurn(S(room), 'sneak', init)).toBe(true);
    expect(usedThisTurn(S(room), 'rider:Spark', init)).toBe(true);
    expect(usedThisTurn(S(room), 'rider:Glow', init)).toBe(false); // control: not once per turn
    room.apply(dm, { t: 'initNext' });
    expect(usedThisTurn(S(room), 'sneak', room.state.initiative)).toBe(false);
    expect(usedThisTurn(S(room), 'rider:Spark', room.state.initiative)).toBe(false);
  });

  it('an effect that ends on attacking goes with the attack (logged); one without the flag stays', () => {
    const room = setup([pc('r', [])], [tok('r', 0), tok('m', 1)]);
    T(room, 'r').effects = [
      { id: 'a', name: 'Veil', condition: 'invisible', consumeOnAttack: true },
      { id: 'b', name: 'Plain veil', condition: 'invisible' },
    ];
    room.apply(dm, hit([]));
    expect(T(room, 'r').effects!.map((e) => e.name)).toEqual(['Plain veil']);
    expect(room.state.rollLog.some((l) => l.label.includes('hết Veil'))).toBe(true);
  });

  it('an effect that ends on moving goes when the token changes square, not on a non-move update', () => {
    const room = setup([pc('r', [])], [tok('r', 0), tok('m', 3)]);
    T(room, 'r').effects = [{ id: 'a', name: 'Shade', endsOnMove: true }, { id: 'b', name: 'Other' }];
    room.apply(dm, { t: 'updateToken', id: 'r', patch: { label: 'r2' } } as ClientAction);
    expect(T(room, 'r').effects!.length).toBe(2);
    room.apply(dm, { t: 'updateToken', id: 'r', patch: { x: 0, y: 0 } } as ClientAction); // same square
    expect(T(room, 'r').effects!.length).toBe(2);
    room.apply(dm, { t: 'updateToken', id: 'r', patch: { x: 1, y: 0 } } as ClientAction);
    expect(T(room, 'r').effects!.map((e) => e.name)).toEqual(['Other']);
  });
});
