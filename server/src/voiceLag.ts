import type { TrackInfo } from './recordings.js';

/**
 * A bot track can run late for a long stretch: the network stalls, the bot writes silence for the
 * hole, then the held-up packets arrive at once, and everything after them sits later until the
 * person pauses (0.4 s for half an hour, 27/12/2026). When the same person also has a browser mic
 * (on the video's clock), the two are compared and the late stretch is moved back.
 */
export const LAG_RATE = 4000;

/** Later than this = a stall; below it is Discord's ordinary delay (0.03 to 0.25 s). */
const LATE_SEC = 0.28;
const MAX_LAG_SEC = 2;
const WIN_SEC = 20;
const STEP_SEC = 30;
const MIN_PEAK = 20;

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const cos = new Float64Array(half);
    const sin = new Float64Array(half);
    for (let k = 0; k < half; k++) {
      cos[k] = Math.cos((-2 * Math.PI * k) / len);
      sin[k] = Math.sin((-2 * Math.PI * k) / len);
    }
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = re[b] * cos[k] - im[b] * sin[k];
        const xi = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
  }
}

/** Phase correlation of two equal-length pieces: c[MAX+k] = how well `late` matches `ref` k samples later. Null on silence. */
function correlate(late: Float32Array, ref: Float32Array): Float64Array | null {
  const loud = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / Math.max(1, x.length)) > 1e-4;
  if (!loud(late) || !loud(ref)) return null;
  let n = 1;
  while (n < late.length * 2) n <<= 1;
  // both real signals in one transform: late in the real part, ref in the imaginary part
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(late);
  im.set(ref);
  fft(re, im);
  const pr = new Float64Array(n);
  const pi = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const m = (n - k) % n;
    const ar = (re[k] + re[m]) / 2;
    const ai = (im[k] - im[m]) / 2;
    const br = (im[k] + im[m]) / 2;
    const bi = (re[m] - re[k]) / 2;
    const xr = ar * br + ai * bi;
    const xi = ai * br - ar * bi;
    const mag = Math.hypot(xr, xi) + 1e-9;
    pr[k] = xr / mag;
    pi[k] = -xi / mag; // conjugated: a forward transform then gives the inverse
  }
  fft(pr, pi);
  const max = Math.min(MAX_LAG_SEC * LAG_RATE, (n >> 1) - 1);
  const c = new Float64Array(2 * max + 1);
  for (let k = -max; k <= max; k++) c[max + k] = pr[(k + n) % n];
  const std = Math.sqrt(c.reduce((s, v) => s + v * v, 0) / c.length) || 1;
  return c.map((v) => v / std);
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

export interface LateStretch {
  /** Video seconds, on the late track's own (uncorrected) times. */
  from: number;
  to: number;
  /** Seconds to move it back. */
  shift: number;
}

/**
 * Stretches where `late` runs behind `ref`. Both are mono at LAG_RATE; `lateAt` / `refAt` = the video
 * second of their first sample.
 */
export function lateStretches(late: Float32Array, lateAt: number, ref: Float32Array, refAt: number): LateStretch[] {
  const cut = (x: Float32Array, at: number, t: number, sec: number) => {
    const i = Math.round((t - at) * LAG_RATE);
    return i < 0 || i + sec * LAG_RATE > x.length ? null : x.subarray(i, i + sec * LAG_RATE);
  };
  const begin = Math.max(lateAt, refAt);
  const end = Math.min(lateAt + late.length / LAG_RATE, refAt + ref.length / LAG_RATE);
  const pts: { t: number; lag: number }[] = [];
  for (let t = begin; t + WIN_SEC <= end; t += STEP_SEC) {
    const a = cut(late, lateAt, t, WIN_SEC);
    const b = cut(ref, refAt, t, WIN_SEC);
    const c = a && b && correlate(a, b);
    if (!c) continue;
    let best = 0;
    for (let i = 1; i < c.length; i++) if (c[i] > c[best]) best = i;
    if (c[best] >= MIN_PEAK) pts.push({ t, lag: (best - (c.length - 1) / 2) / LAG_RATE });
  }
  if (pts.length < 3) return [];
  const smooth = pts.map((_, i) => median(pts.slice(Math.max(0, i - 1), i + 2).map((p) => p.lag)));
  const usual = smooth.filter((l) => l <= LATE_SEC);
  const base = usual.length ? median(usual) : 0.1;

  // (compared at the delays measured right there: within one stretch the delay creeps by some 0.1 s)
  /** The moment between two windows where the lag changes from `a` to `b`, moved to a pause. */
  const boundary = (t0: number, t1: number, a: number, b: number): number => {
    const at = (c: Float64Array, lag: number) => {
      const mid = (c.length - 1) / 2 + Math.round(lag * LAG_RATE);
      return Math.max(...c.subarray(Math.max(0, mid - 0.03 * LAG_RATE), mid + 0.03 * LAG_RATE));
    };
    const w = 4;
    const votes: { t: number; v: number }[] = []; // > 0: still at the first lag
    for (let t = t0; t <= t1 + WIN_SEC - w; t += 1) {
      const x = cut(late, lateAt, t, w);
      const y = cut(ref, refAt, t, w);
      const c = x && y && correlate(x, y);
      if (c) votes.push({ t: t + w / 2, v: at(c, a) - at(c, b) });
    }
    let where = (t0 + t1 + WIN_SEC) / 2;
    let best = -Infinity;
    for (let i = 0; i <= votes.length && votes.length; i++) {
      const s = votes.reduce((n, p, j) => n + (j < i ? p.v : -p.v), 0);
      if (s > best) {
        best = s;
        where = i === 0 ? votes[0].t : i === votes.length ? votes[i - 1].t : (votes[i - 1].t + votes[i].t) / 2;
      }
    }
    let quiet = where;
    let low = Infinity;
    for (let t = where - 2.5; t <= where + 2.5; t += 0.05) {
      const p = cut(late, lateAt, t - 0.15, 0.3);
      if (!p) continue;
      const e = p.reduce((n, v) => n + v * v, 0) * (1 + Math.abs(t - where) / 100);
      if (e < low) {
        low = e;
        quiet = t;
      }
    }
    return quiet;
  };

  const out: LateStretch[] = [];
  for (let i = 0; i < pts.length; ) {
    if (smooth[i] <= LATE_SEC) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < pts.length && smooth[j + 1] > LATE_SEC) j++;
    if (j - i >= 2) {
      const lag = median(smooth.slice(i, j + 1));
      out.push({
        from: i === 0 ? lateAt : boundary(pts[i - 1].t, pts[i].t, smooth[i - 1], smooth[i]),
        to: j === pts.length - 1 ? Infinity : boundary(pts[j].t, pts[j + 1].t, smooth[j], smooth[j + 1]),
        shift: lag - base,
      });
    }
    i = j + 1;
  }
  return out;
}

/** Cut a track at its late stretches: the same file several times, each piece with its own start and limits. */
export function splitLate(t: TrackInfo, since: number, late: LateStretch[]): TrackInfo[] {
  if (!late.length) return [t];
  const ms = (sec: number) => Math.round(since + sec * 1000);
  const out: TrackInfo[] = [];
  let from: number | undefined;
  for (const s of late) {
    if (s.from * 1000 + since > t.startMs + 1) out.push({ ...t, ...(from ? { fromMs: from } : {}), toMs: ms(s.from) });
    const d = Math.round(s.shift * 1000);
    out.push({ ...t, startMs: t.startMs - d, endMs: t.endMs - d, ...(s.from * 1000 + since > t.startMs + 1 ? { fromMs: ms(s.from) - d } : {}), ...(s.to < Infinity ? { toMs: ms(s.to) - d } : {}) });
    from = s.to < Infinity ? ms(s.to) : undefined;
  }
  if (from) out.push({ ...t, fromMs: from });
  return out;
}
