import { describe, expect, it } from 'vitest';
import { adjustHorde, adjustSupplies, nightsLeft, normalizeHorde, resolveHordeNight, undoHorde, type HordeState } from './hordeSwarm.js';

const meta = { id: 'e', ts: 0 };
function town(): HordeState {
  return normalizeHorde({
    horde: 6,
    decay: 2,
    settlements: [
      { id: 'a', name: 'A', supplies: 10 },
      { id: 'b', name: 'B', supplies: 4 },
      { id: 'c', name: 'C', supplies: 5, decay: 1 },
    ],
  });
}
const sup = (h: HordeState) => Object.fromEntries(h.settlements.map((s) => [s.id, s.supplies]));

describe('horde swarm', () => {
  it('a night: strong settlements hold, weak ones lose the difference, the horde takes it, everyone eats', () => {
    const n = resolveHordeNight(town(), {}, meta);
    // A 10 ≥ 6 holds → eats 2 = 8; B 4 < 6 loses 2 → 2, eats 2 → 0 falls; C 5 < 6 loses 1 → 4, eats 1 → 3
    expect(sup(n)).toEqual({ a: 8, b: 0, c: 3 });
    expect(n.horde).toBe(6 + 2 + 1);
    expect(n.settlements.find((s) => s.id === 'b')!.lost).toBe(true);
    const r = Object.fromEntries(n.log[0].results!.map((x) => [x.settlementId, x.outcome]));
    expect(r).toEqual({ a: 'held', b: 'fell', c: 'beaten' });
  });

  it('a settlement the party fights for always wins that night, but still eats', () => {
    const n = resolveHordeNight(town(), { defended: ['b'] }, meta);
    expect(sup(n).b).toBe(2);
    expect(n.horde).toBe(7); // only C lost
    expect(n.log[0].results!.find((x) => x.settlementId === 'b')!.outcome).toBe('defended');
  });

  it('control: without the defence the same settlement falls', () => {
    const n = resolveHordeNight(town(), { defended: [] }, meta);
    expect(n.settlements.find((s) => s.id === 'b')!.lost).toBe(true);
  });

  it('fallen settlements are skipped; every settlement faces the horde from the start of the night', () => {
    const h = normalizeHorde({ horde: 5, decay: 0, settlements: [{ id: 'x', name: 'X', supplies: 3 }, { id: 'y', name: 'Y', supplies: 6 }, { id: 'z', name: 'Z', supplies: 0 }] });
    const n = resolveHordeNight(h, {}, meta);
    // X loses 2 (horde 5 vs 3) but Y still faces 5, not 7 → holds
    expect(sup(n)).toEqual({ x: 1, y: 6, z: 0 });
    expect(n.horde).toBe(7);
    expect(n.log[0].results!.map((r) => r.settlementId)).toEqual(['x', 'y']);
  });

  it('manual changes and undo', () => {
    let h = adjustHorde(town(), 1, 'NPC chết', meta);
    expect(h.horde).toBe(7);
    h = adjustSupplies(h, [{ settlementId: 'b', delta: 3 }], 'Tiếp tế', meta);
    expect(sup(h).b).toBe(7);
    h = resolveHordeNight(h, {}, meta);
    h = undoHorde(h);
    expect(sup(h)).toEqual({ a: 10, b: 7, c: 5 });
    h = undoHorde(undoHorde(h));
    expect(h.horde).toBe(6);
    expect(sup(h).b).toBe(4);
    expect(h.log).toHaveLength(0);
  });

  it('a fallen settlement given supplies stands again', () => {
    const n = resolveHordeNight(town(), {}, meta);
    const back = adjustSupplies(n, [{ settlementId: 'b', delta: 5 }], '', meta);
    expect(back.settlements.find((s) => s.id === 'b')!.lost).toBeUndefined();
  });

  it('nights left if nothing changes', () => {
    const h = town();
    expect(nightsLeft(h.settlements[1], h)).toBe(1);
    // A: 10→8 (held), 8→6 (held, horde 6 = 6), 6→4, then 4 vs 6 → 2 → 0
    expect(nightsLeft(h.settlements[0], h)).toBe(4);
  });
});
