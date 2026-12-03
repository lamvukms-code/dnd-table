import { audio, loadClip } from './sfx.js';
import { bus, hiss, noise, sample, tone } from './cineSound.js';
import { getBoardVolume } from './soundboard.js';

/**
 * The DM's storytelling cues (shared/src/storyCues.ts), played on every screen when the DM presses
 * one. Where the server has recorded clips for a cue under /sounds/story/<cue>/ (free CC0 packs, see
 * sounds/README.md) they are played, layered in time (a winch, then the iron crashing down); a cue
 * with no clips — or a server with no files at all — falls back to the WebAudio synthesis below.
 * They follow the soundboard volume (the DM's sounds), and "⏹ Dừng hết" stops them like the clips.
 */

type Out = AudioNode;
interface Ctx {
  c: AudioContext;
  out: Out;
  t: number;
}

let storyMaster: GainNode | null = null;
const live = new Set<{ stop: (fade?: number) => void }>();

function storyOut(c: AudioContext): GainNode {
  if (!storyMaster) {
    storyMaster = c.createGain();
    // a limiter: layered clips + synthesis must not clip, even with the soundboard at full volume
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -6;
    lim.knee.value = 3;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.25;
    storyMaster.connect(lim).connect(c.destination);
  }
  storyMaster.gain.value = getBoardVolume();
  return storyMaster;
}

/** A simple room: a feedback echo through a low-pass, mixed under the dry signal. */
function space(c: AudioContext, out: Out, delay: number, feedback: number, cutoff: number, wet = 0.5): Out {
  const input = c.createGain();
  input.connect(out);
  const d = c.createDelay(2);
  d.delayTime.value = delay;
  const fb = c.createGain();
  fb.gain.value = feedback;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  const w = c.createGain();
  w.gain.value = wet;
  input.connect(d);
  d.connect(lp).connect(fb).connect(d);
  lp.connect(w).connect(out);
  return input;
}

function lowpass(c: AudioContext, out: Out, freq: number, q = 0.7): Out {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  f.Q.value = q;
  f.connect(out);
  return f;
}

function panner(c: AudioContext, out: Out, pan: number): Out {
  if (!c.createStereoPanner) return out;
  const p = c.createStereoPanner();
  p.pan.value = pan;
  p.connect(out);
  return p;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// --- bells and knocks

/** One bell strike: inharmonic partials, the low ones ringing longest, plus the clapper's tick. */
function bell(c: AudioContext, out: Out, t: number, f: number, peak: number, ring: number) {
  const partials: [number, number, number][] = [
    [0.5, 0.5, 1],
    [1, 0.8, 0.8],
    [1.183, 0.5, 0.6],
    [1.506, 0.35, 0.5],
    [2, 0.45, 0.45],
    [2.514, 0.22, 0.3],
    [2.662, 0.18, 0.28],
    [3.011, 0.15, 0.22],
    [4.166, 0.08, 0.15],
  ];
  for (const [ratio, amp, len] of partials) tone(c, out, t, ring * len, peak * amp, f * ratio, f * ratio, 'sine', 0.003);
  hiss(c, out, t, 0.05, peak * 0.4, 'bandpass', f * 6, undefined, 2, 0.001);
}

function knock(c: AudioContext, out: Out, t: number, peak: number) {
  tone(c, out, t, 0.12, peak, 160, 70, 'sine', 0.002);
  hiss(c, out, t, 0.06, peak * 0.7, 'bandpass', 900, 500, 1.5, 0.001);
}

function heartbeat(c: AudioContext, out: Out, t: number, peak: number) {
  tone(c, out, t, 0.14, peak, 70, 45, 'sine', 0.004);
  tone(c, out, t + 0.22, 0.12, peak * 0.7, 62, 42, 'sine', 0.004);
}

// --- voices

/** A vowel-ish voice: a buzz through two formant filters, with a pitch contour. */
function voice(c: AudioContext, out: Out, t: number, dur: number, peak: number, f0: number, f1: number, formants: [number, number], vibrato = 5, type: OscillatorType = 'sawtooth') {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.linearRampToValueAtTime(f1, t + dur);
  const v = c.createOscillator();
  v.frequency.value = vibrato;
  const vd = c.createGain();
  vd.gain.value = f0 * 0.02;
  v.connect(vd).connect(o.frequency);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + Math.min(0.4, dur * 0.25));
  g.gain.setValueAtTime(peak, t + dur * 0.7);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  for (const fq of formants) {
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = fq;
    bp.Q.value = 6;
    o.connect(bp).connect(g);
  }
  g.connect(out);
  o.start(t);
  v.start(t);
  o.stop(t + dur + 0.05);
  v.stop(t + dur + 0.05);
}

/** A rough growl: a low buzz whose pitch jitters, low-passed. */
function growl(c: AudioContext, out: Out, t: number, dur: number, peak: number, f: number) {
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f, t);
  o.frequency.linearRampToValueAtTime(f * 0.75, t + dur);
  const j = c.createBufferSource();
  j.buffer = noise(c);
  j.loop = true;
  j.playbackRate.value = 0.02;
  const jd = c.createGain();
  jd.gain.value = f * 0.35;
  j.connect(jd).connect(o.frequency);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 500;
  lp.Q.value = 4;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + dur * 0.3);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(lp).connect(g).connect(out);
  o.start(t);
  j.start(t, Math.random());
  o.stop(t + dur + 0.05);
  j.stop(t + dur + 0.05);
}

/** Rising and falling rumble of noise (thunder, a cave-in). */
function rumble(c: AudioContext, out: Out, t: number, dur: number, peak: number, cutoff: number, attack = 0.15) {
  hiss(c, out, t, dur, peak, 'lowpass', cutoff, cutoff * 0.4, 0.8, attack);
  tone(c, out, t, dur * 0.8, peak * 0.6, 48, 32, 'sine', attack);
}

// --- recorded clips (git-ignored files under public/sounds/story/<cue>/<name>.ogg)

const manifestMods = import.meta.glob('./data/soundManifest.json', { eager: true });
const manifest = ((Object.values(manifestMods)[0] as { default?: unknown } | undefined)?.default ?? {}) as Record<string, string[]>;
const STORY_FILES = new Set(manifest.story ?? []);

/** One layer: a random clip among `pick` (names in the cue's folder), started `at` seconds in. */
interface Layer {
  pick: string[];
  at: number;
  vol?: number;
  /** Playback rate (a little random spread is added): < 1 sounds bigger and slower. */
  rate?: number;
  /** 'room' = a short echo, 'far' = distant (low-passed, long echo), 'deep' = muffled under ground. */
  fx?: 'room' | 'far' | 'deep';
  pan?: number;
}
interface Recorded {
  layers: Layer[];
  /** Also play the synthesised cue underneath (a bell's long tail, a cave-in's low shake). */
  synth?: boolean;
}

const seq = (pick: string[], times: number[], extra: Omit<Layer, 'pick' | 'at'> = {}): Layer[] => times.map((at) => ({ pick, at, ...extra }));
const ZOMBIE = ['z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7'];

const RECORDED: Record<string, Recorded> = {
  'bell-toll': { layers: seq(['gong1', 'gong2'], [0, 2.4, 4.8], { rate: 0.55, vol: 0.3, fx: 'far' }), synth: true },
  'bell-small': { layers: [{ pick: ['bell1', 'bell3'], at: 0, vol: 0.6, fx: 'room' }] },
  'knock-door': { layers: [0, 0.36, 0.72].map((at, i) => ({ pick: [`k${i + 1}`], at, vol: 0.9, fx: 'room' as const })) },
  heartbeat: {
    layers: [
      { pick: ['slow'], at: 0, vol: 0.9 },
      { pick: ['slow'], at: 1.6, vol: 0.9 },
      ...seq(['fast'], [3.0, 3.75, 4.45, 5.1, 5.7], { vol: 1 }),
    ],
  },
  glass: {
    layers: [
      { pick: ['big1', 'big2', 'big3', 'big4'], at: 0, vol: 0.8, fx: 'room' },
      { pick: ['small1', 'small2', 'small3'], at: 0.25, vol: 0.4, fx: 'room' },
    ],
  },
  scream: { layers: [{ pick: ['horror'], at: 0, vol: 0.6, fx: 'far', pan: 0.4 }] },
  thunder: { layers: [{ pick: ['clap', 'storm'], at: 0, vol: 0.9 }] },
  'cave-in': {
    layers: [
      { pick: ['crash1', 'crash2'], at: 0, vol: 0.85, rate: 0.75 },
      ...seq(['stones1', 'stones2', 'stones3'], [0.7, 1.2, 1.9, 2.6], { vol: 0.5, rate: 0.85 }),
    ],
    synth: true,
  },
  gunshot: { layers: [{ pick: ['shot1', 'shot2'], at: 0, vol: 0.9, fx: 'far' }] },
  iron: {
    layers: [
      { pick: ['winch1', 'winch2'], at: 0, vol: 0.6, fx: 'room' },
      { pick: ['hit'], at: 1.7, vol: 0.9, rate: 0.6, fx: 'room' },
    ],
  },
  'door-slam': { layers: [{ pick: ['slam1', 'slam2', 'slam3', 'd1', 'd2', 'd3', 'd4'], at: 0, vol: 0.9, fx: 'room' }] },
  drone: { layers: [{ pick: ['eerie1', 'eerie2', 'eerie3', 'eerie4'], at: 0, vol: 0.3 }], synth: true },
  lock: { layers: [{ pick: ['l1', 'l2'], at: 0, vol: 0.8 }] },
  roar: { layers: [{ pick: ['r1', 'r2', 'r3', 'r4'], at: 0, vol: 0.85, rate: 0.8, fx: 'room' }] },
  groan: { layers: [{ pick: ZOMBIE, at: 0, vol: 0.6, rate: 0.85 }] },
  horde: {
    layers: [
      { pick: ['bed'], at: 0, vol: 0.55 },
      { pick: ZOMBIE, at: 0.6, vol: 0.35, rate: 0.85, pan: -0.6 },
      { pick: ZOMBIE, at: 1.7, vol: 0.35, rate: 0.8, pan: 0.6 },
      { pick: ZOMBIE, at: 3.1, vol: 0.4, rate: 0.9, pan: -0.3 },
      { pick: ZOMBIE, at: 4.4, vol: 0.4, rate: 0.85, pan: 0.4 },
    ],
  },
  slime: { layers: seq(['b1', 'b2'], [0, 0.7], { vol: 0.7, rate: 0.8 }) },
  crowd: { layers: [{ pick: ['bed'], at: 0, vol: 0.5 }] },
};

const storyUrl = (cue: string, name: string) => `/sounds/story/${cue}/${name}.ogg`;

/** The recorded layers this server has files for (a layer with none of its clips is dropped). */
export function recordedLayers(cue: string, have: Set<string> = STORY_FILES): { url: string; layer: Layer }[] {
  const spec = RECORDED[cue];
  if (!spec) return [];
  const out: { url: string; layer: Layer }[] = [];
  for (const layer of spec.layers) {
    const urls = layer.pick.map((n) => storyUrl(cue, n)).filter((u) => have.has(u));
    if (urls.length) out.push({ url: urls[Math.floor(Math.random() * urls.length)], layer });
  }
  return out;
}

function playRecorded({ c, out, t }: Ctx, cue: string): boolean {
  const layers = recordedLayers(cue);
  if (!layers.length) return false;
  const fx: Record<NonNullable<Layer['fx']>, () => Out> = {
    room: () => space(c, out, 0.11, 0.3, 2500, 0.3),
    far: () => space(c, lowpass(c, out, 2400), 0.3, 0.45, 1400, 0.55),
    deep: () => space(c, lowpass(c, out, 420), 0.18, 0.4, 600, 0.6),
  };
  const made: Partial<Record<keyof typeof fx, Out>> = {};
  for (const { url, layer } of layers) {
    let dest: Out = layer.fx ? (made[layer.fx] ??= fx[layer.fx]()) : out;
    if (layer.pan) dest = panner(c, dest, layer.pan);
    void loadClip(url).then((buf) => {
      if (!buf) return;
      const s = c.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = (layer.rate ?? 1) * (0.96 + Math.random() * 0.08);
      const g = c.createGain();
      g.gain.value = layer.vol ?? 1;
      s.connect(g).connect(dest);
      s.start(Math.max(t + layer.at, c.currentTime));
    });
  }
  return true;
}

// --- the cues

const CUES: Record<string, (x: Ctx) => void> = {
  'bell-toll': ({ c, out, t }) => {
    const room = space(c, out, 0.31, 0.45, 1800, 0.45);
    for (let i = 0; i < 3; i++) bell(c, room, t + i * 2.4, 98, 0.55, 5.5);
  },
  'bell-small': ({ c, out, t }) => {
    const room = space(c, out, 0.12, 0.3, 4000, 0.3);
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) bell(c, room, t + i * rnd(0.22, 0.34), rnd(820, 900), 0.22, 1.3);
  },
  'knock-deep': ({ c, out, t }) => {
    const deep = space(c, lowpass(c, out, 420), 0.18, 0.4, 600, 0.6);
    for (let i = 0; i < 3; i++) knock(c, deep, t + i * 0.42, 0.9);
    for (let i = 0; i < 3; i++) knock(c, deep, t + 2.6 + i * 0.42, 0.9);
  },
  'knock-door': ({ c, out, t }) => {
    const room = space(c, out, 0.07, 0.2, 2500, 0.25);
    for (let i = 0; i < 3; i++) {
      knock(c, room, t + i * 0.36, 0.75);
      sample(c, room, t + i * 0.36, /impactWood_heavy/, 0.6);
    }
  },
  heartbeat: ({ c, out, t }) => {
    let at = t;
    for (let i = 0; i < 10; i++) {
      heartbeat(c, out, at, 0.5 + i * 0.05);
      at += Math.max(0.42, 0.95 - i * 0.06);
    }
  },
  stinger: ({ c, out, t }) => {
    const room = space(c, out, 0.21, 0.35, 2200, 0.4);
    tone(c, room, t, 1.4, 0.7, 70, 38, 'sine', 0.003);
    hiss(c, room, t, 0.5, 0.5, 'lowpass', 3000, 300, 0.8, 0.002);
    for (const f of [311, 330, 466, 494]) tone(c, room, t, 2.2, 0.08, f, f * 0.98, 'sawtooth', 0.004);
    tone(c, room, t, 2.4, 0.05, 1480, 1500, 'triangle', 0.01);
    sample(c, room, t, /impactBell_heavy/, 0.5, 0.6);
  },
  drone: ({ c, out, t }) => {
    const dark = lowpass(c, out, 900);
    for (const [f, a] of [
      [55, 0.22],
      [58.3, 0.16],
      [82.4, 0.12],
      [87.3, 0.09],
      [164.8, 0.04],
    ] as const) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(a, t + 3.5);
      g.gain.linearRampToValueAtTime(a * 0.8, t + 5.5);
      g.gain.linearRampToValueAtTime(0.0001, t + 8);
      o.connect(g).connect(dark);
      o.start(t);
      o.stop(t + 8.1);
    }
    hiss(c, out, t + 1, 6, 0.05, 'bandpass', 400, 1200, 3, 2.5);
  },
  whisper: ({ c, out, t }) => {
    let at = t;
    for (let i = 0; i < 14; i++) {
      const p = panner(c, out, rnd(-0.9, 0.9));
      const len = rnd(0.12, 0.45);
      hiss(c, p, at, len, rnd(0.12, 0.25), 'bandpass', rnd(1800, 4200), rnd(1200, 3500), rnd(4, 9), 0.04);
      if (Math.random() < 0.5) hiss(c, p, at + 0.03, 0.06, 0.18, 'highpass', 5000, undefined, 0.7, 0.005);
      at += len * rnd(0.6, 1.4) + (i % 4 === 3 ? 0.35 : 0);
    }
  },
  glass: ({ c, out, t }) => {
    const room = space(c, out, 0.09, 0.25, 6000, 0.3);
    hiss(c, room, t, 0.35, 1.2, 'highpass', 3000, 6000, 0.7, 0.001);
    for (let i = 0; i < 12; i++) tone(c, room, t + rnd(0, 0.7), rnd(0.08, 0.25), rnd(0.1, 0.22), rnd(2500, 6500), undefined, 'sine', 0.001);
    sample(c, room, t, /impactGlass_heavy/, 0.8);
    sample(c, room, t + 0.08, /impactGlass_medium/, 0.6);
  },
  scream: ({ c, out, t }) => {
    const far = space(c, lowpass(c, panner(c, out, rnd(-0.6, 0.6)), 2600), 0.27, 0.5, 1500, 0.7);
    voice(c, far, t, 1.6, 1.1, 520, 720, [900, 2600], 7);
    voice(c, far, t + 1.5, 0.9, 0.8, 700, 380, [800, 2400], 6);
  },
  thunder: ({ c, out, t }) => {
    hiss(c, out, t, 0.25, 0.6, 'highpass', 1500, 600, 0.7, 0.001);
    rumble(c, out, t + 0.15, 4.5, 0.75, 700, 0.3);
    rumble(c, out, t + 1.4, 3, 0.45, 400, 0.6);
  },
  'cave-in': ({ c, out, t }) => {
    rumble(c, out, t, 5, 0.85, 320, 0.4);
    for (let i = 0; i < 9; i++) {
      const at = t + 0.3 + rnd(0, 3.2);
      tone(c, out, at, rnd(0.15, 0.4), rnd(0.25, 0.5), rnd(70, 140), 40, 'sine', 0.002);
      sample(c, out, at, /stones|item_stone|impactMining/, rnd(0.3, 0.6), rnd(0.6, 0.9));
    }
    sample(c, out, t + 0.2, /impactWood_heavy/, 0.6, 0.6);
  },
  gunshot: ({ c, out, t }) => {
    const echo = space(c, out, 0.38, 0.4, 1200, 0.5);
    hiss(c, echo, t, 0.18, 1.8, 'lowpass', 6000, 800, 0.7, 0.001);
    tone(c, echo, t, 0.3, 1.3, 120, 40, 'sine', 0.001);
  },
  iron: ({ c, out, t }) => {
    const room = space(c, out, 0.25, 0.4, 1500, 0.45);
    for (let i = 0; i < 6; i++) sample(c, room, t + i * 0.22, /chain|metal\d/, 0.5);
    for (let i = 0; i < 6; i++) hiss(c, room, t + i * 0.22, 0.12, 0.12, 'bandpass', rnd(2500, 4000), undefined, 6, 0.002);
    const hit = t + 1.6;
    tone(c, room, hit, 2.2, 0.6, 90, 60, 'triangle', 0.002);
    for (const f of [180, 271, 397, 523]) tone(c, room, hit, 1.8, 0.1, f, f, 'sine', 0.002);
    sample(c, room, hit, /impactMetal_heavy|impactPlate_heavy/, 0.9, 0.7);
  },
  'door-slam': ({ c, out, t }) => {
    const room = space(c, out, 0.12, 0.35, 1800, 0.4);
    if (!sample(c, room, t, /doorClose/, 1)) hiss(c, room, t, 0.1, 0.4, 'bandpass', 600, undefined, 1, 0.003);
    tone(c, room, t, 0.35, 0.7, 110, 45, 'sine', 0.002);
  },
  lock: ({ c, out, t }) => {
    if (!sample(c, out, t, /lock/, 1)) {
      for (let i = 0; i < 3; i++) hiss(c, out, t + i * 0.13, 0.04, 0.4, 'bandpass', 3200, undefined, 8, 0.001);
    }
  },
  coins: ({ c, out, t }) => {
    if (!sample(c, out, t, /item_coins|coin/, 1)) {
      for (let i = 0; i < 8; i++) tone(c, out, t + rnd(0, 0.5), 0.2, 0.08, rnd(3000, 5000), undefined, 'sine', 0.001);
    }
  },
  roar: ({ c, out, t }) => {
    const room = space(c, out, 0.2, 0.35, 1500, 0.4);
    if (!sample(c, room, t, /creature_roar/, 1, 0.85)) growl(c, room, t, 1.8, 0.6, 85);
    else growl(c, room, t, 1.6, 0.25, 70);
  },
  groan: ({ c, out, t }) => {
    growl(c, out, t, 2.2, 0.45, rnd(60, 75));
    voice(c, lowpass(c, out, 900), t + 0.1, 2, 0.12, 110, 85, [500, 900], 3);
  },
  horde: ({ c, out, t }) => {
    for (let i = 0; i < 9; i++) {
      const p = panner(c, out, rnd(-0.9, 0.9));
      const at = t + rnd(0, 5);
      growl(c, p, at, rnd(1.4, 2.6), rnd(0.15, 0.3), rnd(55, 85));
      if (i % 3 === 0) sample(c, p, at, /creature_monster|creature_misc/, 0.35, rnd(0.6, 0.75));
    }
    for (let i = 0; i < 16; i++) {
      const at = t + i * 0.42 + rnd(0, 0.15);
      if (!sample(c, out, at, /footstep_(concrete|grass)/, 0.12 + i * 0.015, 0.75)) {
        hiss(c, out, at, 0.12, 0.1, 'lowpass', 500, undefined, 0.7, 0.01);
      }
    }
  },
  slime: ({ c, out, t }) => {
    if (!sample(c, out, t, /creature_slime/, 1)) {
      for (let i = 0; i < 5; i++) tone(c, out, t + i * 0.25, 0.18, 0.3, rnd(150, 300), rnd(60, 100), 'sine', 0.01);
    } else sample(c, out, t + 0.5, /creature_slime/, 0.7, 0.85);
  },
  prayer: ({ c, out, t }) => {
    const nave = space(c, out, 0.33, 0.5, 2000, 0.55);
    // a plain chant: four phrases on D, the crowd spread a little in pitch and time
    const phrase: [number, number][] = [
      [146.8, 1.6],
      [164.8, 1.2],
      [146.8, 1.6],
      [130.8, 2.2],
    ];
    for (let v = 0; v < 6; v++) {
      const p = panner(c, nave, rnd(-0.8, 0.8));
      const shift = v % 2 ? 2 : 1; // half the crowd an octave up
      let at = t + rnd(0, 0.12);
      for (const [f, dur] of phrase) {
        const fq = f * shift * (1 + rnd(-0.012, 0.012));
        voice(c, p, at, dur, 0.3, fq, fq, v % 2 ? [800, 1150] : [600, 1000], 4.5);
        at += dur + 0.12;
      }
    }
  },
  crowd: ({ c, out, t }) => {
    for (let i = 0; i < 26; i++) {
      const p = panner(c, out, rnd(-0.9, 0.9));
      const at = t + rnd(0, 4.3);
      const f = rnd(100, 220);
      voice(c, lowpass(c, p, 1800), at, rnd(0.3, 0.8), rnd(0.14, 0.26), f, f * rnd(0.8, 1.2), [rnd(400, 800), rnd(1000, 1800)], 3);
    }
    hiss(c, out, t, 4.5, 0.1, 'bandpass', 700, undefined, 0.6, 0.6);
  },
};

const LONGEST = 10;

/** Play one cue on this screen (a press from the DM, or the DM's own "listen only" preview). */
export function playStory(cue: string): void {
  const make = CUES[cue];
  const c = audio();
  if (!make || !c || getBoardVolume() <= 0) return;
  const b = bus(c, 1, storyOut(c));
  live.add(b);
  const x = { c, out: b.g, t: c.currentTime + 0.02 };
  if (!playRecorded(x, cue) || RECORDED[cue]?.synth) make(x);
  window.setTimeout(() => {
    if (live.delete(b)) b.stop(0.2);
  }, LONGEST * 1000);
}

/** "⏹ Dừng hết": silence every cue still ringing. */
export function stopStory(): void {
  for (const b of live) b.stop(0.15);
  live.clear();
}

/** For the tests: does every cue id have a sound? */
export const storyCueIds = (): string[] => Object.keys(CUES);
