import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant, SubclassFeatureDef, Token, TokenStatblock } from '@dnd-table/shared';
import { registerFeatureDefs } from '../../shared/src/featurePassives.js';
import { Room } from './room.js';

// made-up features (no setting content)
const player: Participant = { id: 'p1', name: 'An', role: 'player', connected: true } as Participant;
const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const abil = { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const sb = (name: string) => ({ name, abilities: abil, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] }) as unknown as TokenStatblock;
const tok = (id: string, x: number, statblock?: TokenStatblock): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 100, maxHp: 100, armorClass: 10, statblock, effects: [] }) as unknown as Token;
const pc = (id: string, extra: Partial<CharacterSheet> = {}): CharacterSheet =>
  ({
    id, ownerId: player.id, name: id, className: 'Fighter', subclass: 'Test Archer', level: 18, classes: [{ name: 'Fighter', level: 18, subclass: 'Test Archer' }],
    abilities: { ...abil }, proficiencyBonus: 6, saveProficiencies: [], skillProficiencies: [], skillExpertise: [],
    currentHp: 20, maxHp: 100, tempHp: 0, speed: 30, acOverride: 10, inventory: [], actions: [], damageRiders: [], resources: [],
    spellSlots: [], spells: [], features: [], feats: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '', tokenId: id,
    ...extra,
  }) as unknown as CharacterSheet;
const defs = [
  { id: 'shots', class: 'fighter', subclass: 'Test Archer', level: 3, name: 'Shots', description: '', uses: { max: 3, recharge: 'short' } },
  { id: 'refill', class: 'fighter', subclass: 'Test Archer', level: 18, name: 'Refill', description: '', passive: { refillWhenEmpty: 'shots' } },
] as unknown as SubclassFeatureDef[];

function setup(tokens: Token[], sheets: CharacterSheet[]) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-1320-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(...tokens);
  room.state.sheets.push(...sheets);
  room.state.participants.push(player);
  return room;
}
const T = (room: Room, id: string) => room.state.tokens.find((t) => t.id === id)!;
const turn = (room: Room, id: string, phase: string) => (room as unknown as { processTurnEffects(t: Token, p: string): void }).processTurnEffects(T(room, id), phase);

beforeEach(() => {
  registerFeatureDefs(defs);
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // d20 = 11
});
afterEach(() => {
  registerFeatureDefs([]);
  vi.restoreAllMocks();
});

describe('level 13–20 helpers', () => {
  it('a rider that heals: the attacker regains what its parts dealt, other parts do not count', () => {
    const room = setup([tok('me', 0), tok('foe', 1, sb('Foe'))], [pc('me')]);
    room.apply(player, {
      t: 'attack', label: 'me → foe', attackNotation: '1d20+5', targetTokenId: 'foe', attackerTokenId: 'me', attackerSheetId: 'me', attackRange: 'melee',
      damageParts: [{ dice: '1d8', type: 'slashing' }, { dice: '1d8', type: 'force', label: 'Strike', healsAttacker: true }, { dice: '3', type: 'force', label: 'Giant', healsAttacker: true }],
      external: { attack: { total: 20, faces: [15], d20Natural: 15, source: 'dddice' }, crit: false, partTotals: [{ total: 6, faces: [6] }, { total: 5, faces: [5] }, { total: 3, faces: [] }] },
    } as never);
    expect(T(room, 'foe').currentHp).toBe(86);
    expect(room.state.sheets[0].currentHp).toBe(28); // 20 + 5 + 3
  });
  it('a second on-hit effect lands on a failed save and ends on a passed repeat save', () => {
    const room = setup([tok('me', 0), tok('foe', 1, sb('Foe'))], [pc('me')]);
    const read = (dc: number) => ({ id: '', name: 'Read', disadvantageVs: 'me', save: { ability: 'cha', dc, repeat: 'end-of-turn' } });
    room.apply(player, {
      t: 'attack', label: 'me → foe', attackNotation: '1d20+5', targetTokenId: 'foe', attackerTokenId: 'me', attackerSheetId: 'me', attackRange: 'melee',
      damageParts: [{ dice: '1d8', type: 'slashing' }],
      onHit: [{ label: 'Lift', save: { ability: 'cha', dc: 15 }, effect: { id: '', name: 'Lifted', acBonus: -1 }, extraEffect: read(15) }],
      external: { attack: { total: 20, faces: [15], d20Natural: 15, source: 'dddice' }, crit: false, partTotals: [{ total: 6, faces: [6] }] },
    } as never);
    expect(T(room, 'foe').effects!.map((e) => e.name).sort()).toEqual(['Lifted', 'Read']);
    turn(room, 'foe', 'end-of-turn'); // 11 vs 15: stays
    expect(T(room, 'foe').effects!.some((e) => e.name === 'Read')).toBe(true);
    T(room, 'foe').effects = T(room, 'foe').effects!.map((e) => (e.name === 'Read' ? { ...e, save: { ...e.save!, dc: 10 } } : e));
    turn(room, 'foe', 'end-of-turn'); // 11 vs 10: gone
    expect(T(room, 'foe').effects!.some((e) => e.name === 'Read')).toBe(false);
  });
  it('an empty pool regains one use at the start of the turn; a pool with uses left does not', () => {
    const room = setup([tok('me', 0)], [pc('me', { subclassUses: { shots: 3 } })]);
    turn(room, 'me', 'start-of-turn');
    expect(room.state.sheets[0].subclassUses?.shots).toBe(2);
    turn(room, 'me', 'start-of-turn');
    expect(room.state.sheets[0].subclassUses?.shots).toBe(2);
    void dm;
  });
});
