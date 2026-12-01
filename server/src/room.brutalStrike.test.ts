import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Token, TokenStatblock } from '@dnd-table/shared';
import { brutalStrikeDc, brutalStrikeTriggers } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { createToken } from './factory.js';
import { Room } from './room.js';

const sb = (x: Partial<TokenStatblock> = {}) => ({ name: 'Ghoul', ...x }) as TokenStatblock;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-brutal-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  const mk = (label: string, extra: Partial<Token> = {}) => {
    const t = Object.assign(createToken({ label, x: room.state.tokens.length, y: 0, statblock: sb() }), extra);
    t.maxHp = 40;
    t.currentHp = 40;
    room.state.tokens.push(t);
    return t;
  };
  const hit = (t: Token, n: number) => (room as unknown as { applyDamage(t: Token, n: number): unknown }).applyDamage(t, n);
  return { room, mk, hit };
}
/** Every d20 the server rolls comes up `face`. */
const d20 = (face: number) => vi.spyOn(Math, 'random').mockReturnValue((face - 1) / 20 + 0.001);
const lastRoll = (room: Room) => room.state.rollLog.at(-1)?.label ?? '';

afterEach(() => vi.restoreAllMocks());

describe('brutal strike: a hit for more than half its max HP makes a small monster save or die', () => {
  it('DC is 10 or half the damage, whichever is higher; only strictly more than half triggers', () => {
    expect(brutalStrikeDc(21)).toBe(10);
    expect(brutalStrikeDc(36)).toBe(18);
    expect(brutalStrikeTriggers(20, 40, 20)).toBe(false); // exactly half: no
    expect(brutalStrikeTriggers(21, 40, 19)).toBe(true);
    expect(brutalStrikeTriggers(45, 40, 0)).toBe(false); // already down: nothing to save
  });

  it('a failed save kills it, a made one leaves it standing', () => {
    const { room, mk, hit } = setup();
    const a = mk('Ghoul 1');
    d20(9);
    hit(a, 24); // 24 > 20, DC 12
    expect(a.currentHp).toBe(0);
    expect(lastRoll(room)).toContain('DC 12');
    expect(lastRoll(room)).toContain('CHẾT');
    vi.restoreAllMocks();
    const b = mk('Ghoul 2');
    d20(12);
    hit(b, 24);
    expect(b.currentHp).toBe(16);
    expect(lastRoll(room)).toContain('trụ được');
  });

  it('a hit of half or less never asks for a save', () => {
    const { room, mk, hit } = setup();
    const a = mk('Ghoul 1');
    d20(1);
    hit(a, 20);
    expect(a.currentHp).toBe(20);
    expect(room.state.rollLog).toHaveLength(0);
  });

  it('bosses, player characters and player-controlled tokens are immune; the DM can override', () => {
    const { room, mk, hit } = setup();
    d20(1);
    const legendary = mk('Lich', { statblock: sb({ legendaryActionsPerRound: 3 }) });
    const outerGod = mk('Old One', { baneTag: 'greatOne' });
    const marked = mk('Captain', { boss: true });
    const pet = mk('Wolf', { controllerId: 'p' });
    for (const t of [legendary, outerGod, marked, pet]) hit(t, 30);
    expect([legendary, outerGod, marked, pet].map((t) => t.currentHp)).toEqual([10, 10, 10, 10]);
    // a player's character (sheet-linked token) uses ordinary death saves only
    const pc = mk('Kael', { statblock: undefined });
    room.state.sheets.push({ ...blankSheetForTests('p', 'Kael'), tokenId: pc.id, maxHp: 40, currentHp: 40 } as CharacterSheet);
    hit(pc, 30);
    expect(room.state.sheets[0].currentHp).toBe(10);
    expect(room.state.rollLog).toHaveLength(0);
    // the DM demotes a legendary creature to a small monster
    const demoted = mk('Minor Lich', { statblock: sb({ legendaryActionsPerRound: 3 }), boss: false });
    hit(demoted, 30);
    expect(demoted.currentHp).toBe(0);
  });
});
