import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant, Token, TokenStatblock } from '@dnd-table/shared';
import { registerFeatureDefs } from '../../shared/src/featurePassives.js';
import type { SubclassFeatureDef } from '../../shared/src/classFeatures.js';
import { Room } from './room.js';

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const player: Participant = { id: 'p1', name: 'An', role: 'player', connected: true } as Participant;
const abil = { str: 16, dex: 14, con: 14, int: 10, wis: 16, cha: 10 };
const sb = (name: string) => ({ name, abilities: abil, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] }) as unknown as TokenStatblock;
const tok = (id: string, x: number, statblock?: TokenStatblock): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 100, maxHp: 100, armorClass: 10, statblock, effects: [] }) as unknown as Token;
function pc(id: string, className: string, subclass: string, extra: Partial<CharacterSheet> = {}): CharacterSheet {
  return {
    id, ownerId: player.id, name: id, className, subclass, level: 7, classes: [{ name: className, level: 7, subclass }],
    abilities: { ...abil }, proficiencyBonus: 3, saveProficiencies: [], skillProficiencies: [], skillExpertise: [],
    currentHp: 40, maxHp: 40, tempHp: 0, speed: 30, acOverride: 15, inventory: [], actions: [], damageRiders: [], resources: [],
    spellSlots: [], spells: [], features: [], feats: [], currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, notes: '', tokenId: id,
    ...extra,
  } as unknown as CharacterSheet;
}
const defs = [
  { id: 'pool', class: 'ranger', subclass: 'Moonwatch', level: 3, name: 'Phases', description: '', uses: { max: 'prof', recharge: 'long' } },
  { id: 'glow', class: 'ranger', subclass: 'Moonwatch', level: 7, name: 'Glow', description: '', usesFrom: 'pool', passive: { reaction: { kind: 'parry', anyAttack: true, stillHit: { ability: 'con', dc: 30, name: 'Glow: blind', condition: 'blinded' } } } },
  { id: 'ward', class: 'paladin', subclass: 'Oath of Stone', level: 7, name: 'Ward', description: '', passive: { auraDeathSave: { 7: 10, 18: 30 } } },
] as unknown as SubclassFeatureDef[];

function setup(tokens: Token[], sheets: CharacterSheet[]) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-luna-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(...tokens);
  room.state.sheets.push(...sheets);
  room.state.participants.push(player);
  return room;
}
const T = (room: Room, id: string) => room.state.tokens.find((t) => t.id === id)!;
const ext = (total: number, nat: number) => ({ attack: { total, faces: [nat], d20Natural: nat, source: 'dddice' as const }, crit: false });
const shot = (total: number) => ({ t: 'attack', label: 'orc → me', attackNotation: '1d20+5', damageParts: [{ dice: '8', type: 'piercing' }], targetTokenId: 'me', attackerTokenId: 'orc', attackRange: 'ranged', external: ext(total, total - 5) }) as never;

beforeEach(() => {
  registerFeatureDefs(defs);
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // d20 = 11
});
afterEach(() => {
  registerFeatureDefs([]);
  vi.restoreAllMocks();
});

describe('a parry that works on any attack and costs a use of another feature', () => {
  it('a ranged near hit: + PB AC turns it into a miss, reaction and one use spent', () => {
    const room = setup([tok('orc', 4, sb('Orc')), tok('me', 0)], [pc('me', 'Ranger', 'Moonwatch')]);
    room.apply(dm, shot(16));
    const p = room.state.reactPrompts!.find((x) => x.style === 'parry')!;
    expect(p.why).toContain('1 lượt Phases');
    room.apply(player, { t: 'reactResolve', id: p.id, use: true });
    expect(room.state.sheets[0].currentHp).toBe(40);
    expect(T(room, 'me').turnUsed?.reaction).toBe(true);
    expect(room.state.sheets[0].subclassUses?.pool).toBe(1);
    expect(T(room, 'orc').effects?.length ?? 0).toBe(0);
  });
  it('still hits: the attacker saves or is blinded', () => {
    const room = setup([tok('orc', 4, sb('Orc')), tok('me', 0)], [pc('me', 'Ranger', 'Moonwatch')]);
    room.apply(dm, shot(25));
    room.apply(player, { t: 'reactResolve', id: room.state.reactPrompts![0].id, use: true });
    expect(room.state.sheets[0].currentHp).toBe(32);
    expect(T(room, 'orc').effects?.find((e) => e.name === 'Glow: blind')?.condition).toBe('blinded');
  });
  it('a miss anyway: nothing is spent', () => {
    const room = setup([tok('orc', 4, sb('Orc')), tok('me', 0)], [pc('me', 'Ranger', 'Moonwatch')]);
    room.apply(dm, shot(10));
    room.apply(player, { t: 'reactResolve', id: room.state.reactPrompts![0].id, use: true });
    expect(T(room, 'me').turnUsed?.reaction).toBeFalsy();
    expect(room.state.sheets[0].subclassUses?.pool ?? 0).toBe(0);
  });
  it('no use left in the shared pool: no prompt', () => {
    const room = setup([tok('orc', 4, sb('Orc')), tok('me', 0)], [pc('me', 'Ranger', 'Moonwatch', { subclassUses: { pool: 3 } })]);
    room.apply(dm, shot(16));
    expect(room.state.reactPrompts ?? []).toHaveLength(0);
    expect(room.state.sheets[0].currentHp).toBe(32);
  });
});

describe('an aura giving allies advantage on death saves', () => {
  const tick = (room: Room, id: string) => (room as unknown as { deathSaveTick(t: Token): void }).deathSaveTick(T(room, id));
  const lastLog = (room: Room) => room.state.rollLog[room.state.rollLog.length - 1]?.label ?? '';
  const down = { currentHp: 0, deathSaves: { success: 0, fail: 0 } } as unknown as Partial<CharacterSheet>;
  it('an ally within 10 ft rolls with advantage; out of reach or the paladin itself does not', () => {
    const room = setup(
      [tok('pal', 0), tok('near', 2), tok('far', 5)],
      [pc('pal', 'Paladin', 'Oath of Stone', down), pc('near', 'Fighter', 'Champion', down), pc('far', 'Fighter', 'Champion', down)],
    );
    tick(room, 'near');
    expect(lastLog(room)).toContain('lợi thế');
    expect(lastLog(room)).toContain('Ward (pal)');
    tick(room, 'far');
    expect(lastLog(room)).not.toContain('lợi thế');
    tick(room, 'pal');
    expect(lastLog(room)).not.toContain('lợi thế');
  });
});

describe('a type-limited area save', () => {
  const save = (target: string) => ({ t: 'spellSave', targetTokenId: target, ability: 'wis', dc: 30, label: 'Torch', onlyTypes: ['beast', 'monstrosity'], effectOnFail: { id: '', name: 'Scared', condition: 'frightened' } }) as never;
  it('a beast rolls; a humanoid and a character are skipped', () => {
    const wolf = tok('wolf', 1, { ...sb('Wolf'), meta: 'Medium Beast, Unaligned' } as TokenStatblock);
    const guard = tok('guard', 2, { ...sb('Guard'), meta: 'Medium Humanoid, Any Alignment' } as TokenStatblock);
    const room = setup([wolf, guard, tok('me', 0)], [pc('me', 'Monk', 'Way of Ash')]);
    for (const id of ['wolf', 'guard', 'me']) room.apply(dm, save(id));
    expect(T(room, 'wolf').effects?.some((e) => e.name === 'Scared')).toBe(true);
    expect(T(room, 'guard').effects?.length ?? 0).toBe(0);
    expect(T(room, 'me').effects?.length ?? 0).toBe(0);
  });
});
