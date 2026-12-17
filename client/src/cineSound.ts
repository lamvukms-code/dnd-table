import type { NatMood, TravelMode } from '@dnd-table/shared';
import { audio, clipUrl, loadClip, sfxOut } from './sfx.js';
import { getSfxVolume } from './sound.js';

/**
 * Sounds for the table's cinematics (rest, journey, an ambush on the road) and the level-up
 * celebration. Ambience beds (campfire, night forest, waves, wind) stream from the server's
 * git-ignored /sounds/ambience folder when it has them; everything else — and a stand-in for every
 * missing bed — is synthesised in WebAudio, so each cue works with no files at all. Each cue gets its
 * own bus, so stopping it (the DM ends the show, the party gets stopped) silences it at once.
 * All of it follows the SFX volume slider; "off" plays nothing.
 */

const manifestMods = import.meta.glob('./data/soundManifest.json', { eager: true });
const manifest = ((Object.values(manifestMods)[0] as { default?: unknown } | undefined)?.default ?? {}) as Record<string, string[]>;
const ambienceUrl = (re: RegExp) => (manifest.ambience ?? []).find((u) => re.test(u));

type Stop = () => void;
const noop: Stop = () => {};

let noiseBuf: AudioBuffer | null = null;
export function noise(c: AudioContext): AudioBuffer {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** A cue's own output: fades in, and `stop` fades it out and frees it. */
export function bus(c: AudioContext, level = 1, dest?: AudioNode) {
  const g = c.createGain();
  g.gain.value = level;
  g.connect(dest ?? sfxOut() ?? c.destination);
  let stopped = false;
  return {
    g,
    stop(fade = 0.4) {
      if (stopped) return;
      stopped = true;
      const t = c.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + fade);
      window.setTimeout(() => g.disconnect(), (fade + 0.1) * 1000);
    },
  };
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
export function tone(c: AudioContext, out: AudioNode, t: number, dur: number, peak: number, f0: number, f1 = f0, type: OscillatorType = 'sine', attack = 0.005) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain();
  env(g, t, peak, attack, dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
}
export function hiss(c: AudioContext, out: AudioNode, t: number, dur: number, peak: number, type: BiquadFilterType, f0: number, f1?: number, q = 1, attack = 0.01) {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + attack + dur);
  const g = c.createGain();
  env(g, t, peak, attack, dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random());
  s.stop(t + attack + dur + 0.05);
}
/** A steady filtered-noise bed (wheels, wind, water) until the bus stops. */
function hum(c: AudioContext, out: AudioNode, level: number, type: BiquadFilterType, freq: number, q = 0.7, lfoHz = 0, lfoDepth = 0): Stop {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = level;
  s.connect(f).connect(g).connect(out);
  let lfo: OscillatorNode | null = null;
  if (lfoHz > 0) {
    lfo = c.createOscillator();
    lfo.frequency.value = lfoHz;
    const d = c.createGain();
    d.gain.value = level * lfoDepth;
    lfo.connect(d).connect(g.gain);
    lfo.start();
  }
  s.start(0, Math.random());
  return () => {
    try {
      s.stop();
      lfo?.stop();
    } catch {
      /* already stopped */
    }
  };
}
export function sample(c: AudioContext, out: AudioNode, t: number, re: RegExp, vol: number, rate = 1): boolean {
  const url = clipUrl(re);
  if (!url) return false;
  void loadClip(url).then((buf) => {
    if (!buf) return;
    const s = c.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const g = c.createGain();
    g.gain.value = vol;
    s.connect(g).connect(out);
    s.start(Math.max(t, c.currentTime));
  });
  return true;
}

/** A streamed ambience file (an <audio> element: no download-and-decode of a 3 MB file). */
function bed(re: RegExp, level: number, fadeIn = 0.8): { stop: (fade?: number) => void } | null {
  const vol = getSfxVolume();
  const url = ambienceUrl(re);
  if (!url || vol <= 0) return null;
  const a = new Audio(url);
  a.loop = true;
  a.volume = 0;
  a.addEventListener('loadedmetadata', () => {
    if (a.duration > 30) a.currentTime = Math.random() * (a.duration - 20);
  }, { once: true });
  void a.play().catch(() => {});
  let timer = 0;
  const fade = (to: number, sec: number, done?: () => void) => {
    window.clearInterval(timer);
    const from = a.volume;
    const steps = Math.max(1, Math.round((sec * 1000) / 50));
    let i = 0;
    timer = window.setInterval(() => {
      i++;
      a.volume = Math.min(1, Math.max(0, from + ((to - from) * i) / steps));
      if (i >= steps) {
        window.clearInterval(timer);
        done?.();
      }
    }, 50);
  };
  fade(Math.min(1, level * vol), fadeIn);
  let stopped = false;
  return {
    stop(fadeOut = 0.8) {
      if (stopped) return;
      stopped = true;
      fade(0, fadeOut, () => {
        a.pause();
        a.removeAttribute('src');
        a.load();
      });
    },
  };
}

/** Random fire crackles over `dur` seconds (stand-in for the campfire recording). */
function crackle(c: AudioContext, out: AudioNode, t0: number, dur: number) {
  hiss(c, out, t0, dur, 0.05, 'lowpass', 380, undefined, 0.7, 0.6);
  for (let t = t0 + 0.1; t < t0 + dur - 0.2; t += 0.04 + Math.random() * 0.22) {
    hiss(c, out, t, 0.015 + Math.random() * 0.05, 0.05 + Math.random() * 0.18, 'highpass', 1200 + Math.random() * 3000);
  }
}
/** Crickets (stand-in for the night-forest recording). */
function crickets(c: AudioContext, out: AudioNode, t0: number, dur: number) {
  for (let t = t0 + 0.3; t < t0 + dur; t += 0.55 + Math.random() * 0.3) {
    const f = 4200 + Math.random() * 600;
    for (let k = 0; k < 3; k++) tone(c, out, t + k * 0.045, 0.025, 0.02, f);
  }
}
function birds(c: AudioContext, out: AudioNode, t0: number, dur: number) {
  for (let t = t0; t < t0 + dur; t += 0.35 + Math.random() * 0.5) {
    const f = 2400 + Math.random() * 1400;
    tone(c, out, t, 0.07, 0.05, f, f * 1.5);
    tone(c, out, t + 0.1, 0.06, 0.04, f * 1.2, f * 0.9);
  }
}
/** A soft sustained chord (pad) with a slow swell. */
function pad(c: AudioContext, out: AudioNode, t: number, dur: number, freqs: number[], peak: number) {
  for (const f of freqs) {
    for (const det of [-4, 4]) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.detune.value = det;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + dur * 0.4);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
}
function ctxOrNull(): AudioContext | null {
  if (getSfxVolume() <= 0) return null;
  return audio();
}

/** A party rest: campfire (and, for a long rest, the night, then dawn with birds). */
export function restSound(rest: 'short' | 'long', durationMs: number): Stop {
  const c = ctxOrNull();
  if (!c) return noop;
  const dur = durationMs / 1000;
  const b = bus(c);
  const t0 = c.currentTime + 0.05;
  const fire = bed(/Campfire Crackling/, rest === 'long' ? 0.45 : 0.55);
  if (!fire) crackle(c, b.g, t0, dur);
  let night: ReturnType<typeof bed> = null;
  const timers: number[] = [];
  if (rest === 'long') {
    night = bed(/Forest Night/, 0.4, 1.2);
    if (!night) crickets(c, b.g, t0, dur * 0.7);
    // dawn: the night fades, a warm chord rises, birds wake
    timers.push(window.setTimeout(() => night?.stop(1.4), dur * 680));
    pad(c, b.g, t0 + dur * 0.68, dur * 0.34, [261.6, 392, 659.3], 0.035);
    birds(c, b.g, t0 + dur * 0.74, dur * 0.22);
  } else {
    pad(c, b.g, t0 + 0.2, dur - 0.4, [220, 329.6], 0.03);
  }
  timers.push(window.setTimeout(() => fire?.stop(0.9), Math.max(0, durationMs - 900)));
  return () => {
    timers.forEach((t) => window.clearTimeout(t));
    fire?.stop(0.5);
    night?.stop(0.5);
    b.stop(0.5);
  };
}

/** The sound of the party on the move, until stopped: footsteps, a carriage, a boat… */
export function travelLoop(mode: TravelMode): Stop {
  const c = ctxOrNull();
  if (!c) return noop;
  const b = bus(c);
  const out = b.g;
  const stops: Stop[] = [];
  let water: ReturnType<typeof bed> = null;
  let wind: ReturnType<typeof bed> = null;
  if (mode === 'carriage') stops.push(hum(c, out, 0.09, 'lowpass', 180, 0.8, 1.6, 0.5)); // wheels on cobbles
  if (mode === 'boat') {
    water = bed(/Ocean Waves|Mountain Stream/, 0.4);
    if (!water) stops.push(hum(c, out, 0.08, 'lowpass', 500, 0.6, 0.18, 0.8));
  }
  if (mode === 'other') {
    wind = bed(/Desert Wind|Winter Wind/, 0.35);
    if (!wind) stops.push(hum(c, out, 0.06, 'bandpass', 700, 0.5, 0.12, 0.9));
  }
  // a small look-ahead scheduler for the rhythmic part (timers keep running in a background tab)
  let next = c.currentTime + 0.1;
  let step = 0;
  let nextCreak = c.currentTime + 2 + Math.random() * 2;
  const schedule = () => {
    const until = c.currentTime + 0.35;
    while (next < until) {
      const t = next;
      if (mode === 'walk') {
        if (!sample(c, out, t, /footstep_concrete_00/, 0.35, step % 2 ? 0.95 : 1.05)) {
          hiss(c, out, t, 0.06, 0.18, 'lowpass', 900);
          tone(c, out, t, 0.07, 0.25, 95, 50);
        }
        next += 0.52;
      } else if (mode === 'carriage') {
        // a horse's trot: clip-clop, clip-clop
        const f = step % 2 ? 420 : 520;
        tone(c, out, t, 0.045, 0.22, f, f / 2, 'triangle');
        hiss(c, out, t, 0.03, 0.08, 'bandpass', 1800, undefined, 2);
        next += step % 2 ? 0.26 : 0.16;
      } else if (mode === 'boat') {
        // oars: a splash and a pull every couple of seconds
        hiss(c, out, t, 0.4, 0.14, 'bandpass', 900, 260, 0.8, 0.04);
        next += 2.1;
      } else {
        next += 1;
      }
      step++;
    }
    if ((mode === 'carriage' || mode === 'boat') && c.currentTime > nextCreak) {
      sample(c, out, c.currentTime + 0.05, /creak\d/, 0.25, 0.9);
      nextCreak = c.currentTime + 3 + Math.random() * 3;
    }
  };
  schedule();
  const timer = window.setInterval(schedule, 100);
  return () => {
    window.clearInterval(timer);
    water?.stop(0.5);
    wind?.stop(0.5);
    b.stop(0.4);
    window.setTimeout(() => stops.forEach((s) => s()), 600);
  };
}

/** A soft bell when the party gets there. */
export function arriveChime(): void {
  const c = ctxOrNull();
  if (!c) return;
  const b = bus(c);
  const t = c.currentTime + 0.05;
  for (const [i, f] of [660, 880].entries()) {
    const at = t + i * 0.22;
    tone(c, b.g, at, 2.2, 0.16, f);
    tone(c, b.g, at, 1.4, 0.05, f * 2.01);
    tone(c, b.g, at, 0.9, 0.025, f * 3.03);
  }
  window.setTimeout(() => b.stop(0.2), 3200);
}

/** The party is stopped on the road: a boom, a dissonant brass stab, a trembling high note. */
export function ambushStinger(): void {
  const c = ctxOrNull();
  if (!c) return;
  const b = bus(c);
  const out = b.g;
  const t = c.currentTime + 0.03;
  tone(c, out, t, 1.6, 0.8, 72, 32);
  hiss(c, out, t, 1.1, 0.35, 'lowpass', 1400, 120);
  sample(c, out, t + 0.02, /impactBell_heavy/, 0.35, 0.7);
  for (const f of [98, 103.8, 146.8]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(250, t);
    lp.frequency.exponentialRampToValueAtTime(2200, t + 0.22);
    lp.frequency.exponentialRampToValueAtTime(400, t + 1.8);
    const g = c.createGain();
    env(g, t, 0.13, 0.03, 1.9);
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + 2.1);
  }
  // high strings, tremolo
  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.value = 1244;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t + 0.2);
  g.gain.linearRampToValueAtTime(0.04, t + 0.5);
  g.gain.linearRampToValueAtTime(0.0001, t + 2.4);
  const trem = c.createGain();
  trem.gain.value = 0.5;
  const lfo = c.createOscillator();
  lfo.frequency.value = 11;
  const depth = c.createGain();
  depth.gain.value = 0.5;
  lfo.connect(depth).connect(trem.gain);
  o.connect(trem).connect(g).connect(out);
  o.start(t + 0.2);
  lfo.start(t + 0.2);
  o.stop(t + 2.5);
  lfo.stop(t + 2.5);
  tone(c, out, t + 0.5, 1.0, 0.45, 60, 34); // second, smaller hit
  window.setTimeout(() => b.stop(0.3), 3000);
}

/** A short rising fanfare with a shimmer, for a level-up. */
export function levelUpFanfare(): void {
  const c = ctxOrNull();
  if (!c) return;
  const b = bus(c);
  const out = b.g;
  const t = c.currentTime + 0.05;
  hiss(c, out, t, 0.5, 0.1, 'bandpass', 400, 4000, 1.2, 0.05);
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => {
    tone(c, out, t + i * 0.11, 0.34, 0.2, f, f, 'triangle');
    tone(c, out, t + i * 0.11, 0.2, 0.03, f * 2, f * 2, 'square');
  });
  const chord = t + 0.48;
  for (const f of notes) tone(c, out, chord, 1.7, 0.09, f, f, 'triangle', 0.03);
  tone(c, out, chord, 1.9, 0.12, 261.6, 261.6, 'sine', 0.03);
  for (let i = 0; i < 9; i++) {
    const at = chord + 0.05 + Math.random() * 1.3;
    const f = 2200 + Math.random() * 3000;
    tone(c, out, at, 0.35, 0.035, f);
  }
  window.setTimeout(() => b.stop(0.3), 2800);
}

/** The natural 20 / natural 1 show, timed to its pictures: the die hits at 0.3 s. */
export function natMomentSound(mood: NatMood): void {
  const c = ctxOrNull();
  if (!c) return;
  const b = bus(c);
  const out = b.g;
  const t = c.currentTime + 0.02;
  const hit = t + 0.3;
  const brass = (at: number, dur: number, peak: number, f0: number, f1 = f0) => {
    // a muted horn: saw through a lowpass
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1100;
    f.Q.value = 2.5;
    f.connect(out);
    tone(c, f, at, dur, peak, f0, f1, 'sawtooth', 0.04);
  };
  if (mood === 'triumph') {
    hiss(c, out, t, 0.28, 0.14, 'bandpass', 300, 5000, 1.2, 0.2);
    tone(c, out, hit, 0.5, 0.5, 120, 45);
    hiss(c, out, hit, 0.35, 0.22, 'highpass', 3500);
    [392, 523.25, 659.25, 783.99].forEach((f, i) => brass(hit + 0.12 + i * 0.09, i === 3 ? 1.1 : 0.14, 0.16, f));
    for (const f of [523.25, 659.25]) tone(c, out, hit + 0.39, 1.1, 0.08, f, f, 'triangle', 0.03);
    for (let i = 0; i < 8; i++) tone(c, out, hit + 0.45 + Math.random() * 0.9, 0.3, 0.03, 2300 + Math.random() * 2800);
  } else if (mood === 'menace') {
    tone(c, out, hit, 0.9, 0.55, 90, 32);
    hiss(c, out, hit, 0.9, 0.2, 'lowpass', 700, 90);
    brass(hit + 0.1, 0.5, 0.2, 110);
    brass(hit + 0.1, 0.5, 0.12, 116.5);
    brass(hit + 0.65, 1.1, 0.24, 103.8, 98);
    brass(hit + 0.65, 1.1, 0.14, 155.6, 146.8);
  } else if (mood === 'grave') {
    tone(c, out, hit, 2, 0.3, 130.8, 130.8, 'sine', 0.01);
    tone(c, out, hit, 1.4, 0.07, 311.1, 311.1, 'sine', 0.01);
    tone(c, out, hit + 0.02, 0.3, 0.3, 70, 40);
  } else {
    // a slide whistle down, a clonk, then: a sad trombone for us, a boing for them
    tone(c, out, t, 0.28, 0.1, 1500, 420, 'sine', 0.02);
    tone(c, out, hit, 0.14, 0.4, 210, 120, 'triangle');
    tone(c, out, hit + 0.2, 0.1, 0.22, 190, 120, 'triangle');
    if (mood === 'blunder') {
      [293.7, 277.2, 261.6].forEach((f, i) => brass(hit + 0.45 + i * 0.3, 0.25, 0.2, f, f * 0.97));
      for (let i = 0; i < 5; i++) brass(hit + 1.35 + i * 0.13, 0.12, 0.2 - i * 0.025, 246.9 - i * 5, 236 - i * 5);
    } else {
      for (let i = 0; i < 4; i++) tone(c, out, hit + 0.42 + i * 0.17, 0.15, 0.22 - i * 0.04, 150, 420 - i * 45, 'triangle');
    }
  }
  window.setTimeout(() => b.stop(0.3), 2700);
}
