import { describe, expect, it } from 'vitest';
import { LAG_RATE, lateStretches, splitLate } from './voiceLag.js';

/** Speech-like noise: bursts with pauses, repeatable. */
function voice(sec: number, seed = 1): Float32Array {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
  const x = new Float32Array(sec * LAG_RATE);
  for (let i = 0; i < x.length; i++) x[i] = (i / LAG_RATE) % 5 < 4.2 ? rnd() * 0.2 : 0;
  return x;
}
/** `x` delayed by lag(t) seconds. */
const delayed = (x: Float32Array, lag: (t: number) => number) => x.map((_, i) => x[Math.round(i - lag(i / LAG_RATE) * LAG_RATE)] ?? 0);

describe('late stretches of a bot track', () => {
  const ref = voice(400);

  it('finds a long late stretch, where it ends, and how much to move it', () => {
    const r = lateStretches(delayed(ref, (t) => (t < 204.6 ? 0.45 : 0.05)), 10, ref, 10);
    expect(r).toHaveLength(1);
    expect(r[0].from).toBe(10);
    expect(Math.abs(r[0].to - 214.6)).toBeLessThan(1);
    expect(r[0].shift).toBeCloseTo(0.4, 2);
  });

  it('still finds the end when the delay crept during the stretch', () => {
    const r = lateStretches(delayed(ref, (t) => (t < 100 ? 0.05 : t < 250 ? 0.48 : t < 309.6 ? 0.38 : 0.05)), 0, ref, 0);
    expect(r).toHaveLength(1);
    expect(Math.abs(r[0].from - 100)).toBeLessThan(1);
    expect(Math.abs(r[0].to - 309.6)).toBeLessThan(1);
  });

  it("leaves Discord's ordinary delay, and another person's voice, alone", () => {
    expect(lateStretches(delayed(ref, () => 0.2), 10, ref, 10)).toEqual([]);
    expect(lateStretches(voice(400, 77), 10, ref, 10)).toEqual([]);
  });

  it('cuts the track into pieces that meet at the pause', () => {
    const t = { file: 'a.ogg', participantId: 'd', label: 'A', startMs: 11_000, endMs: 401_000, bytes: 1 };
    expect(splitLate(t, 1_000, [])).toEqual([t]);
    expect(splitLate(t, 1_000, [{ from: 10, to: 200, shift: 0.4 }])).toEqual([
      { ...t, startMs: 10_600, endMs: 400_600, toMs: 200_600 },
      { ...t, fromMs: 201_000 },
    ]);
    expect(splitLate(t, 1_000, [{ from: 100, to: Infinity, shift: 0.4 }])).toEqual([
      { ...t, toMs: 101_000 },
      { ...t, startMs: 10_600, endMs: 400_600, fromMs: 100_600 },
    ]);
  });
});
