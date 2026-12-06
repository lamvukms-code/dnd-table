import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClientAction, Participant, Token, TokenStatblock } from '@dnd-table/shared';
import { isAfterHitSpell } from '@dnd-table/shared';
import { Room } from './room.js';

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const abil = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const sb = (name: string) => ({ name, abilities: abil, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] }) as unknown as TokenStatblock;
const tok = (id: string, x: number): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 200, maxHp: 200, armorClass: 10, statblock: sb(id), effects: [] }) as unknown as Token;

function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-smite-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(tok('a', 0), tok('b', 1), tok('c', 2));
  return room;
}
const hit = (nat: number, target = 'b'): ClientAction => ({
  t: 'attack', label: 'Longsword', attackNotation: '1d20+5', damageParts: [{ dice: '0', type: 'slashing' }],
  targetTokenId: target, attackerTokenId: 'a', attackRange: 'melee',
  external: { attack: { total: nat + 5, faces: [nat], d20Natural: nat, source: 'dddice' }, crit: nat === 20 },
});
const smite = (target = 'b', afterHit = true): ClientAction => ({
  t: 'damage', label: 'Divine Smite (phép)', damageParts: [{ dice: '2d8', type: 'radiant' }], targetTokenId: target,
  attackerTokenId: 'a', afterHit,
  // dddice said 2 — ignored when the smite becomes a crit (re-rolled as one)
  external: [{ total: 2, faces: [1, 1] }],
});
const hp = (room: Room, id: string): number => room.state.tokens.find((t) => t.id === id)!.currentHp ?? 0;
const lastLabel = (room: Room) => room.state.rollLog[room.state.rollLog.length - 1].label;

describe('smite cast after a hit', () => {
  it('a smite after a crit on the same target is rolled as a crit (dice maxed + one more)', () => {
    const room = setup();
    room.apply(dm, hit(20));
    const before = hp(room, 'b');
    room.apply(dm, smite());
    expect(before - hp(room, 'b')).toBeGreaterThanOrEqual(17); // 16 + 1d8
    expect(lastLabel(room)).toContain('chí mạng');
  });
  it('a smite after an ordinary hit keeps its rolled dice', () => {
    const room = setup();
    room.apply(dm, hit(15));
    const before = hp(room, 'b');
    room.apply(dm, smite());
    expect(before - hp(room, 'b')).toBe(2);
  });
  it('the crit counts only for the target that was crit', () => {
    const room = setup();
    room.apply(dm, hit(20, 'b'));
    const before = hp(room, 'c');
    room.apply(dm, smite('c'));
    expect(before - hp(room, 'c')).toBe(2);
  });
  it('a plain damage roll (not after a hit) is never upgraded', () => {
    const room = setup();
    room.apply(dm, hit(20));
    const before = hp(room, 'b');
    room.apply(dm, smite('b', false));
    expect(before - hp(room, 'b')).toBe(2);
  });
  it('recognises smite spells by name', () => {
    expect(isAfterHitSpell('Divine Smite')).toBe(true);
    expect(isAfterHitSpell('Rebellious Smite')).toBe(true);
    expect(isAfterHitSpell('Magic Missile')).toBe(false);
  });
});
