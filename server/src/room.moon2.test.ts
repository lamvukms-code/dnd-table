import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerMoonRules, type CharacterSheet, type Participant, type Token } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

// Neutral test moons for the second batch of moon rules.
beforeAll(() => {
  registerMoonRules({
    moons: {
      gloom: {
        effects: [{ who: { monster: true }, name: 'Gloom', rollPenaltyInLight: { dice: '4', light: 'moon', scopes: ['save'] } }],
        initiativeDisadvantageInDark: true,
      },
      slick: { spellConditionImmunity: [{ who: { types: ['humanoid'] }, conditions: ['restrained'] }] },
      brave: { effects: [{ who: { monster: true }, name: 'Brave', saveAdvantageVs: ['frightened'] }] },
      cold: { madness: { ability: 'con', autoPassIfResists: 'cold', outcome: 'exhaustion' } },
      wild: { madness: { tableBonus: 10 } },
    },
  });
  const dir = mkdtempSync(join(tmpdir(), 'mad-'));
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
const sb = (meta: string) => ({ name: meta, meta, cr: '1', abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiencyBonus: 2, saveProficiencies: [], skills: [], initiativeMod: 0, actions: [], traits: [] });
const mon = (id: string, meta: string, extra: object = {}): Token =>
  ({ id, label: id, x: 2, y: 2, size: 'medium', color: '#fff', hidden: false, currentHp: 30, maxHp: 30, armorClass: 12, effects: [], statblock: sb(meta), ...extra }) as unknown as Token;
function setup(...tokens: Token[]) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-moon2-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm);
  room.state.tokens.push(...tokens);
  return room;
}
const raise = (room: Room, key: string) => room.apply(dm, { t: 'setMoon', moon: { key, name: key } });
const lastLabel = (room: Room) => room.state.rollLog.at(-1)?.label ?? '';

describe('moon rules, second batch (server)', () => {
  it('bane: a die off saves only while it stands in moonlight', () => {
    const room = setup(mon('m', 'Medium beast', { light: 'moon' }));
    raise(room, 'gloom');
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // d20 = 11, +0
    room.apply(dm, { t: 'spellSave', targetTokenId: 'm', ability: 'dex', dc: 9, label: 'Trap' });
    expect(lastLabel(room)).toMatch(/−4/);
    expect(lastLabel(room)).toMatch(/DÍNH|✘|thất bại|fail/i); // 11 − 4 = 7 < 9
    // control: out of the moonlight, no penalty
    room.state.tokens[0].light = 'bright';
    room.apply(dm, { t: 'spellSave', targetTokenId: 'm', ability: 'dex', dc: 9, label: 'Trap' });
    expect(lastLabel(room)).not.toMatch(/−4/);
  });

  it('initiative: disadvantage in darkness under the moon', () => {
    const room = setup(mon('m', 'Medium beast', { light: 'dark' }), mon('n', 'Medium beast', { light: 'bright' }));
    raise(room, 'gloom');
    room.apply(dm, { t: 'initRollAll' });
    const logs = room.state.rollLog.map((l) => l.label).join('\n');
    expect(logs).toMatch(/m: initiative bất lợi/);
    expect(logs).not.toMatch(/n: initiative bất lợi/);
  });

  it('a spell cannot restrain a matching creature; control: a beast still can be', () => {
    const room = setup(mon('h', 'Medium humanoid'), mon('b', 'Medium beast'));
    raise(room, 'slick');
    vi.spyOn(Math, 'random').mockReturnValue(0); // saves fail
    const fx = { id: 'x', name: 'Web', condition: 'restrained' as const };
    room.apply(dm, { t: 'spellSave', targetTokenId: 'h', ability: 'dex', dc: 15, label: 'Web', effectOnFail: fx, fromSpell: true } as never);
    room.apply(dm, { t: 'spellSave', targetTokenId: 'b', ability: 'dex', dc: 15, label: 'Web', effectOnFail: fx, fromSpell: true } as never);
    expect(room.state.tokens[0].effects?.some((e) => e.condition === 'restrained')).toBe(false);
    expect(room.state.tokens[1].effects?.some((e) => e.condition === 'restrained')).toBe(true);
  });

  it('advantage on saves against frightened', () => {
    const room = setup(mon('m', 'Medium beast'));
    raise(room, 'brave');
    room.apply(dm, { t: 'spellSave', targetTokenId: 'm', ability: 'wis', dc: 10, label: 'Fear', effectOnFail: { id: 'f', name: 'Fear', condition: 'frightened' } });
    expect(lastLabel(room)).toMatch(/lợi thế/);
  });

  it('madness under a moon: another ability, auto success with the resistance, exhaustion instead of the table', () => {
    const pc = Object.assign(blankSheetForTests('p', 'P'), { tokenId: 'pc' }) as CharacterSheet;
    const resist = { id: 'r', name: 'r', resist: ['cold'] };
    const room = setup(mon('pc', 'x'), mon('ice', 'Medium beast', { effects: [resist] }));
    room.state.sheets.push(pc);
    raise(room, 'cold');
    vi.spyOn(Math, 'random').mockReturnValue(0); // saves fail
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['pc', 'ice'], dc: 15, tier: 'short' });
    const logs = room.state.rollLog.map((l) => l.label).join('\n');
    expect(logs).toMatch(/pc: CON cứu/);
    expect(logs).toMatch(/ice: CON cứu .*tự đạt: kháng cold.*VỮNG/);
    expect(room.state.sheets[0].exhaustion).toBe(1);
    expect(room.state.sheets[0].madness ?? []).toEqual([]); // no table roll
  });

  it('madness table bonus (+10, at most 100)', () => {
    const pc = Object.assign(blankSheetForTests('p', 'P'), { tokenId: 'pc' }) as CharacterSheet;
    const room = setup(mon('pc', 'x'));
    room.state.sheets.push(pc);
    raise(room, 'wild');
    vi.spyOn(Math, 'random').mockReturnValue(0); // save fails; d100 = 1 → 11
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['pc'], dc: 15, tier: 'short' });
    expect(room.state.sheets[0].madness?.[0]?.roll).toMatch(/^d100 11/);
  });
});
