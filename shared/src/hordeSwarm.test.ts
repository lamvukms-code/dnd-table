import { describe, expect, it } from 'vitest';
import { adjustHorde, adjustSupplies, hordeShares, nightsLeft, normalizeHorde, resolveHordeNight, undoHorde, type HordeState } from './hordeSwarm.js';

const meta = { id: 'e', ts: 0 };
function town(): HordeState {
  return normalizeHorde({
    horde: 15,
    decay: 2,
    settlements: [
      { id: 'a', name: 'A', supplies: 10 },
      { id: 'b', name: 'B', supplies: 3 },
      { id: 'c', name: 'C', supplies: 5, decay: 1 },
    ],
  });
}
const sup = (h: HordeState) => Object.fromEntries(h.settlements.map((s) => [s.id, s.supplies]));

describe('horde swarm', () => {
  it('the horde splits its strength between standing settlements; the remainder goes to the weakest', () => {
    expect(Object.fromEntries(hordeShares(town()))).toEqual({ a: 5, b: 5, c: 5 });
    const h = normalizeHorde({ horde: 8, settlements: [{ id: 'x', name: 'X', supplies: 6 }, { id: 'y', name: 'Y', supplies: 2 }, { id: 'z', name: 'Z', supplies: 4 }, { id: 'w', name: 'W', supplies: 0 }] });
    // 3 standing (W fell): 2 each, 2 left over → Y (2) then Z (4)
    expect(Object.fromEntries(hordeShares(h))).toEqual({ x: 2, y: 3, z: 3 });
  });

  it('a night: each settlement faces its share; losers give the difference to the horde; everyone eats', () => {
    const n = resolveHordeNight(town(), {}, meta);
    // shares 5: A 10 holds → 8; B 3 < 5 loses 2 → 1, eats 1 → 0 falls; C 5 = 5 holds → eats 1 → 4
    expect(sup(n)).toEqual({ a: 8, b: 0, c: 4 });
    expect(n.horde).toBe(17);
    expect(n.settlements.find((s) => s.id === 'b')!.lost).toBe(true);
    const r = Object.fromEntries(n.log[0].results!.map((x) => [x.settlementId, [x.outcome, x.horde]]));
    expect(r).toEqual({ a: ['held', 5], b: ['fell', 5], c: ['held', 5] });
  });

  it('a settlement the party fights for always wins that night (its share is wasted), but still eats', () => {
    const n = resolveHordeNight(town(), { defended: ['b'] }, meta);
    expect(sup(n).b).toBe(1);
    expect(n.horde).toBe(15);
    expect(n.log[0].results!.find((x) => x.settlementId === 'b')!.outcome).toBe('defended');
  });

  it('control: without the defence the same settlement falls', () => {
    const n = resolveHordeNight(town(), { defended: [] }, meta);
    expect(n.settlements.find((s) => s.id === 'b')!.lost).toBe(true);
  });

  it('fallen settlements are skipped and the split is fixed at the start of the night', () => {
    const h = normalizeHorde({ horde: 7, decay: 0, settlements: [{ id: 'x', name: 'X', supplies: 3 }, { id: 'y', name: 'Y', supplies: 6 }, { id: 'z', name: 'Z', supplies: 0 }] });
    const n = resolveHordeNight(h, {}, meta);
    // 2 standing: X (weakest) 4, Y 3. X loses 1; Y still faces 3, not more → holds
    expect(sup(n)).toEqual({ x: 2, y: 6, z: 0 });
    expect(n.horde).toBe(8);
    expect(n.log[0].results!.map((r) => r.settlementId)).toEqual(['x', 'y']);
  });

  it('manual changes and undo', () => {
    let h = adjustHorde(town(), 1, 'NPC chết', meta);
    expect(h.horde).toBe(16);
    h = adjustSupplies(h, [{ settlementId: 'b', delta: 3 }], 'Tiếp tế', meta);
    expect(sup(h).b).toBe(6);
    h = resolveHordeNight(h, {}, meta);
    h = undoHorde(h);
    expect(sup(h)).toEqual({ a: 10, b: 6, c: 5 });
    h = undoHorde(undoHorde(h));
    expect(h.horde).toBe(15);
    expect(sup(h).b).toBe(3);
    expect(h.log).toHaveLength(0);
  });

  it('a fallen settlement given supplies stands again', () => {
    const n = resolveHordeNight(town(), {}, meta);
    const back = adjustSupplies(n, [{ settlementId: 'b', delta: 5 }], '', meta);
    expect(back.settlements.find((s) => s.id === 'b')!.lost).toBeUndefined();
  });

  it('nights left plays the whole region forward (fewer settlements = bigger shares)', () => {
    const h = town();
    expect(nightsLeft(h.settlements[1], h)).toBe(1);
    // night 2: horde 17 over A (8) and C (4): A 8 holds, C 9 → falls; night 3: A faces all 22 → falls
    expect(nightsLeft(h.settlements[2], h)).toBe(2);
    expect(nightsLeft(h.settlements[0], h)).toBe(3);
  });
});
