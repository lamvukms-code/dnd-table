import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { partyMadnessDc, registerMoonRules, type CharacterSheet, type Participant, type Token } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

// Neutral test moons for the third batch (madness triggers, long rest, swimmers).
beforeAll(() => {
  registerMoonRules({
    madnessDcTable: [
      { maxLevel: 4, dc: 11 },
      { maxLevel: 999, dc: 15 },
    ],
    moons: {
      rise: { madness: { onRise: { who: { types: ['humanoid'] }, tier: 'short', failBy5Tier: 'long' } } },
      burn: { madness: { onTurnDamage: { type: 'fire', tier: 'short' } } },
      stare: { madness: { onFailedSave: { ability: 'wis', tier: 'short' } } },
      chill: { madness: { onGain: { ability: 'con', autoPassIfResists: 'cold', exhaustion: 1 }, onPassText: 'ink' } },
      sea: { effects: [{ who: { monster: true, swimMin: 30 }, name: 'Swim → fly' }] },
    },
  });
  const dir = mkdtempSync(join(tmpdir(), 'mad3-'));
  const rows = [{ lo: 1, hi: 100, theme: 'T', effects: ['a', 'b', 'c'] }];
  writeFileSync(join(dir, 'm.json'), JSON.stringify({ short: rows, long: rows, indefinite: rows }));
  process.env.MADNESS_FILE = join(dir, 'm.json');
});
afterAll(() => {
  registerMoonRules({});
  delete process.env.MADNESS_FILE;
});
afterEach(() => vi.restoreAllMocks());

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const tok = (id: string, extra: object = {}): Token =>
  ({ id, label: id, x: 2, y: 2, size: 'medium', color: '#fff', hidden: false, currentHp: 30, maxHp: 30, armorClass: 12, effects: [], ...extra }) as unknown as Token;
const pcSheet = (tokenId: string, level = 3) => Object.assign(blankSheetForTests('p', tokenId), { tokenId, level, maxHp: 30, currentHp: 30 }) as CharacterSheet;
function setup(tokens: Token[], sheets: CharacterSheet[] = []) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-moon3-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm);
  room.state.tokens.push(...tokens);
  room.state.sheets.push(...sheets);
  return room;
}
const raise = (room: Room, key: string) => room.apply(dm, { t: 'setMoon', moon: { key, name: key } });
const logs = (room: Room) => room.state.rollLog.map((l) => l.label).join('\n');

describe('moon rules, third batch (server)', () => {
  it('Madness DC from the party level', () => {
    expect(partyMadnessDc([pcSheet('a', 3), pcSheet('b', 4)])).toBe(11);
    expect(partyMadnessDc([pcSheet('a', 7), pcSheet('b', 9)])).toBe(15);
  });

  it('rising: characters save against madness; failing by 5+ gives the worse tier', () => {
    const room = setup([tok('pc')], [pcSheet('pc')]);
    vi.spyOn(Math, 'random').mockReturnValue(0); // d20 = 1 → fails by 5+
    raise(room, 'rise');
    expect(logs(room)).toMatch(/mọc · Madness → pc: WIS cứu .* vs DC 11 — DÍNH \(trượt từ 5/);
    expect(room.state.sheets[0].madness?.[0]?.tier).toBe('long');
  });

  it('fire ≥ level in one turn → one madness save (not twice in the same turn); control: less fire, no save', () => {
    const room = setup([tok('pc')], [pcSheet('pc', 5)]);
    raise(room, 'burn');
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // saves pass, damage rolls are fixed numbers anyway
    const hit = (n: number) => room.apply(dm, { t: 'spellSave', targetTokenId: 'pc', ability: 'dex', dc: 30, label: 'Fire', damageOnFail: [{ dice: String(n), type: 'fire' }] });
    vi.spyOn(Math, 'random').mockReturnValue(0); // the dex save fails so the damage lands
    hit(3);
    expect(logs(room)).not.toMatch(/Madness →/);
    hit(3); // 6 ≥ level 5
    hit(3);
    expect(logs(room).match(/trong 1 lượt.*Madness →/g)?.length).toBe(1);
  });

  it('a failed WIS save gives a madness with no save; a failed madness save does not chain', () => {
    const room = setup([tok('pc')], [pcSheet('pc')]);
    raise(room, 'stare');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    room.apply(dm, { t: 'spellSave', targetTokenId: 'pc', ability: 'wis', dc: 15, label: 'Charm' });
    expect(room.state.sheets[0].madness?.length).toBe(1);
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['pc'], dc: 15, tier: 'short' });
    expect(room.state.sheets[0].madness?.length).toBe(2); // the madness save's own failure only
    // control: a failed DEX save does nothing
    room.apply(dm, { t: 'spellSave', targetTokenId: 'pc', ability: 'dex', dc: 15, label: 'Trap' });
    expect(room.state.sheets[0].madness?.length).toBe(2);
  });

  it('gaining a madness: CON save or exhaustion; cold resistance passes; a passed madness save says the pass text', () => {
    const room = setup([tok('pc'), tok('pc2', { effects: [{ id: 'r', name: 'r', resist: ['cold'] }] })], [pcSheet('pc'), pcSheet('pc2')]);
    raise(room, 'chill');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['pc', 'pc2'], dc: 15, tier: 'short' });
    expect(room.state.sheets[0].madness?.length).toBe(1); // still a real madness
    expect(room.state.sheets[0].exhaustion).toBe(1);
    expect(room.state.sheets[1].exhaustion ?? 0).toBe(0);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['pc'], dc: 5, tier: 'short' });
    expect(logs(room)).toMatch(/pc: ink/);
  });

  it('a monster that swims 30 ft gets the effect; control: a walker does not', () => {
    const swimmer = tok('fish', { statblock: { name: 'Fish', meta: 'Large beast', abilities: { str: 10, dex: 10, con: 10, int: 2, wis: 10, cha: 2 }, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] } });
    const room = setup([swimmer, tok('dog', { statblock: { ...swimmer.statblock!, name: 'Dog' } })]);
    room.state.bestiary = [
      { id: 'f', name: 'Fish', speedNote: 'swim 40 ft.' },
      { id: 'd', name: 'Dog', speedNote: '' },
    ] as never;
    raise(room, 'sea');
    expect(room.state.tokens[0].effects?.some((e) => e.name === '🌕 Swim → fly')).toBe(true);
    expect(room.state.tokens[1].effects ?? []).toEqual([]);
  });
});
