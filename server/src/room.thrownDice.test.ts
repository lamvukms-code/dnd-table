import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { externalRollResult, maxedDice, rollNotation, thrownFromFaces, thrownOf, type DamagePart, type RollResult } from '@dnd-table/shared';
import { createToken } from './factory.js';
import { Room } from './room.js';

const room = () => new Room(join(mkdtempSync(join(tmpdir(), 'room-thrown-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
type Inner = {
  rollDamageParts(p: DamagePart[], crit: boolean, ext: undefined): { combined: RollResult };
  mechDamage(t: unknown, p: { dice: string; type: string }[], label: string): number;
};
const parts = [{ dice: '2d6+3', type: 'slashing' }, { dice: '1d8', type: 'fire' }] as DamagePart[];

afterEach(() => vi.restoreAllMocks());

describe('damage rolls carry the dice to throw on screen', () => {
  it('lists every die with its size, matching the total', () => {
    const { combined } = (room() as unknown as Inner).rollDamageParts(parts, false, undefined);
    expect(combined.thrown!.map((d) => d.sides)).toEqual([6, 6, 8]);
    expect(combined.thrown!.reduce((n, d) => n + d.value, 3)).toBe(combined.total);
  });

  it('a crit throws the maxed dice on their top face plus the extra die of each part', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { combined } = (room() as unknown as Inner).rollDamageParts(parts, true, undefined);
    expect(combined.thrown).toEqual([
      { sides: 6, value: 6 }, { sides: 6, value: 6 }, { sides: 6, value: 1 },
      { sides: 8, value: 8 }, { sides: 8, value: 1 },
    ]);
    expect(combined.thrown!.reduce((n, d) => n + d.value, 3)).toBe(combined.total);
  });

  it('damage from monster mechanics carries its dice too', () => {
    const r = room();
    const t = Object.assign(createToken({ label: 'A', x: 0, y: 0 }), { maxHp: 50, currentHp: 50 });
    r.state.tokens.push(t);
    (r as unknown as Inner).mechDamage(t, [{ dice: '3d4', type: 'fire' }], 'burst');
    const e = r.state.rollLog.find((x) => x.damage)!;
    expect(e.result.thrown!.map((d) => d.sides)).toEqual([4, 4, 4]);
    expect(e.result.thrown!.reduce((n, d) => n + d.value, 0)).toBe(e.result.total);
  });

  it('throws nothing when faces and notation do not line up, or there are no dice', () => {
    expect(thrownFromFaces('2d6', [3])).toEqual([]);
    expect(maxedDice('5')).toEqual([]);
    expect(thrownOf(externalRollResult('1d6', { total: 3, faces: [3] }))).toEqual([]);
    expect(thrownOf(rollNotation('2d20kh1'))).toHaveLength(1);
  });
});
