import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClientAction, Participant, Token, TokenStatblock } from '@dnd-table/shared';
import { registerMonsterMechanics } from '@dnd-table/shared';
import { Room } from './room.js';

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const abil = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const sb = (name: string) => ({ name, abilities: abil, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] }) as unknown as TokenStatblock;
const tok = (id: string, name: string, x: number, hp = 100): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: hp, maxHp: 100, armorClass: 10, statblock: sb(name), effects: [] }) as unknown as Token;

registerMonsterMechanics({
  'test burner': [
    {
      kind: 'stance', name: 'Burning', trigger: 'onDamageType', damageType: 'fire',
      patch: { note: 'burns', effect: { turnDamage: { dice: '1d4', type: 'fire' } } }, from: 'Flammable',
    },
  ],
  'test torn': [
    {
      kind: 'stance', name: 'Torn', trigger: 'hpAtMost', hpAtMost: 50, uses: 1,
      patch: { effect: { rollAdvantage: ['attack'], attackersAdvantage: true, attackersAdvantageKeep: true } }, from: 'Torn',
    },
  ],
  'test leech': [{ kind: 'lifesteal', actions: ['Bite'], fraction: 0.5, oncePerTurn: true, from: 'Feed' }],
  'test full leech': [{ kind: 'lifesteal', actions: ['Bite'], from: 'Drain' }],
});

function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-stance-fx-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm);
  return room;
}
const dmg = (room: Room, t: Token, n: number, types: string[]) =>
  (room as unknown as { applyDamage(t: Token, n: number, o: { types: string[] }): unknown }).applyDamage(t, n, { types });
const bite = (attacker: string, target: string, dealt: number): ClientAction =>
  ({
    t: 'attack', label: 'Bite', attackNotation: '1d20+5', damageParts: [{ dice: String(dealt), type: 'piercing' }],
    targetTokenId: target, attackerTokenId: attacker, attackRange: 'melee', actionName: 'Bite',
    external: { attack: { total: 25, faces: [15], d20Natural: 15, source: 'dddice' }, crit: false },
  }) as unknown as ClientAction;

describe('stance effect patch', () => {
  it('a stance puts its effect fields on its effect (burning: damage at the start of each turn)', () => {
    const room = setup();
    const t = tok('b', 'Test Burner', 0);
    room.state.tokens.push(t);
    dmg(room, t, 2, ['fire']);
    const fx = t.effects!.find((e) => e.name === 'Burning');
    expect(fx?.turnDamage).toEqual({ dice: '1d4', type: 'fire' });
    expect(fx?.note).toBe('burns');
  });
  it('control: other damage types do not set it on fire', () => {
    const room = setup();
    const t = tok('b', 'Test Burner', 0);
    room.state.tokens.push(t);
    dmg(room, t, 2, ['cold']);
    expect(t.effects!.some((e) => e.name === 'Burning')).toBe(false);
  });
  it('advantage both ways once its HP falls to the threshold', () => {
    const room = setup();
    const t = tok('t', 'Test Torn', 0, 60);
    room.state.tokens.push(t);
    dmg(room, t, 5, ['slashing']);
    expect(t.effects!.some((e) => e.name === 'Torn')).toBe(false); // 55 > 50
    dmg(room, t, 5, ['slashing']);
    const fx = t.effects!.find((e) => e.name === 'Torn');
    expect(fx).toMatchObject({ rollAdvantage: ['attack'], attackersAdvantage: true, attackersAdvantageKeep: true });
  });
});

describe('lifesteal fraction and once per turn', () => {
  function fight(name: string) {
    const room = setup();
    const a = tok('a', name, 0, 50);
    const b = tok('b', 'Victim', 1, 200);
    room.state.tokens.push(a, b);
    room.state.initiative = { ...room.state.initiative, running: true, round: 1 } as never;
    return { room, a, b };
  }
  it('heals half the damage, rounded down, only on the first hit of its turn', () => {
    const { room, a } = fight('Test Leech');
    room.apply(dm, bite('a', 'b', 9));
    expect(a.currentHp).toBe(54); // +4 (half of 9)
    room.apply(dm, bite('a', 'b', 9));
    expect(a.currentHp).toBe(54); // second hit this turn: nothing
  });
  it('control: without fraction / once it heals the full damage on every hit', () => {
    const { room, a } = fight('Test Full Leech');
    room.apply(dm, bite('a', 'b', 9));
    room.apply(dm, bite('a', 'b', 9));
    expect(a.currentHp).toBe(68);
  });
});
