import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerMoonRules, type CharacterSheet, type Participant, type Token } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

// Neutral test moons for the fourth batch (a moon's own madness effects).
beforeAll(() => {
  registerMoonRules({
    moons: {
      ember: {
        madness: {
          effects: {
            all: [{ name: 'Sticky', speedHalf: true, acBonus: -2, saveMod: { abilities: ['dex'], amount: -2 }, noReactions: true }],
            short: [{ name: 'Burning', turnDamage: { dice: '1d4', type: 'fire' }, attackRiders: [{ dice: '1d4', type: 'fire', label: 'Burn', melee: true }] }],
            long: [{ name: 'Broken', damageOnGain: { dice: '7', type: 'necrotic' }, conditions: ['prone', 'incapacitated'], saveDisadvantage: ['wis'] }],
          },
        },
      },
      heat: { madness: { onTurnDamage: { type: 'fire', tier: 'short' } } },
    },
  });
  const dir = mkdtempSync(join(tmpdir(), 'mad4-'));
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
const tok = (id: string): Token => ({ id, label: id, x: 2, y: 2, size: 'medium', color: '#fff', hidden: false, currentHp: 30, maxHp: 30, armorClass: 12, effects: [] }) as unknown as Token;
const pcSheet = (tokenId: string, level = 3) => Object.assign(blankSheetForTests('p', tokenId), { tokenId, level, maxHp: 30, currentHp: 30 }) as CharacterSheet;
function setup(key: string) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-moon4-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm);
  room.state.tokens.push(tok('pc'));
  room.state.sheets.push(pcSheet('pc', 5));
  room.apply(dm, { t: 'setMoon', moon: { key, name: key } });
  return room;
}
const fxNames = (room: Room) => (room.state.tokens[0].effects ?? []).map((e) => e.name);

describe("moon rules, fourth batch: the moon's own madness effects (server)", () => {
  it('short madness: the moon\'s all-tier and short effects go on the token, tied to the madness', () => {
    const room = setup('ember');
    vi.spyOn(Math, 'random').mockReturnValue(0); // the madness save fails
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['pc'], dc: 15, tier: 'short' });
    const id = room.state.sheets[0].madness?.[0]?.id;
    expect(fxNames(room)).toEqual(['🌀 Sticky', '🌀 Burning']);
    const fx = room.state.tokens[0].effects!;
    expect(fx.every((e) => e.madnessId === id)).toBe(true);
    expect(fx[0]).toMatchObject({ speedHalf: true, acBonus: -2, noReactions: true, saveMod: { abilities: ['dex'], amount: -2 } });
    expect(fx[1].turnDamage).toEqual({ dice: '1d4', type: 'fire' });
    // the madness ends (cured on the sheet) → its effects go
    room.apply(dm, { t: 'upsertSheet', sheet: { ...room.state.sheets[0], madness: [] } } as never);
    expect(fxNames(room)).toEqual([]);
  });

  it('long madness: damage when gained, one effect per condition, WIS saves at disadvantage; −2 DEX saves', () => {
    const room = setup('ember');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['pc'], dc: 15, tier: 'long' });
    expect(room.state.sheets[0].currentHp).toBe(30 - 7);
    const conds = room.state.tokens[0].effects!.map((e) => e.condition).filter(Boolean);
    expect(conds).toEqual(['prone', 'incapacitated']);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    room.apply(dm, { t: 'spellSave', targetTokenId: 'pc', ability: 'wis', dc: 1, label: 'X' });
    expect(room.state.rollLog.at(-1)?.label).toMatch(/bất lợi/);
  });

  it('only the fire share of a mixed hit counts for the turn threshold; control: enough fire triggers it', () => {
    const room = setup('heat');
    vi.spyOn(Math, 'random').mockReturnValue(0); // the dex save fails, the damage lands
    room.apply(dm, { t: 'spellSave', targetTokenId: 'pc', ability: 'dex', dc: 30, label: 'Mixed', damageOnFail: [{ dice: '2', type: 'fire' }, { dice: '10', type: 'slashing' }] });
    expect(room.state.rollLog.map((l) => l.label).join('\n')).not.toMatch(/trong 1 lượt/);
    room.apply(dm, { t: 'spellSave', targetTokenId: 'pc', ability: 'dex', dc: 30, label: 'Fire', damageOnFail: [{ dice: '4', type: 'fire' }] });
    expect(room.state.rollLog.map((l) => l.label).join('\n')).toMatch(/6 fire trong 1 lượt/);
  });
});
