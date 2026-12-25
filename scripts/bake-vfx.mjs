/**
 * Bake Eteru-ThreeJS-VFX effects (SunneV, Apache 2.0) into the flipbooks VfxLayer plays.
 *
 *   git clone --depth 1 https://github.com/SunneV/Eteru-ThreeJS-VFX   (needs `three` in its node_modules)
 *   git -C <clone> apply <this repo>/scripts/eteru-topdown.patch       (camera above the map)
 *   node scripts/bake-vfx.mjs <clone> <raw dir> [name ...]
 *   python scripts/bake-vfx.py <raw dir> client/src/assets/vfx
 *
 * Players never run these shaders: the app only ships the sheets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const FRAMES = 24;
const SIZE = 192;
// id: Eteru preset; from/to: the part of its timeline worth showing; d: camera distance (m);
// colors: repaint to the colour the app gives that damage type.
const EFFECTS = {
  fire: { id: 221, from: 0.02, to: 0.9, d: 14 },
  cold: { id: 454, from: 0.46, to: 0.97, d: 21 },
  lightning: { id: 501, from: 0.2, to: 0.72, d: 14 },
  thunder: { id: 966, from: 0.02, to: 0.98, d: 13 },
  acid: { id: 647, from: 0.04, to: 0.98, d: 11 },
  poison: { id: 330, from: 0.02, to: 0.85, d: 11 },
  necrotic: { id: 797, from: 0.02, to: 0.92, d: 14, colors: ['#1d0b33', '#5b2a96', '#c79bff'] },
  radiant: { id: 742, from: 0.76, to: 0.99, d: 14 },
  force: { id: 783, from: 0.5, to: 0.84, d: 13, colors: ['#5136a8', '#a884ff', '#f1e6ff'] },
  psychic: { id: 4007, from: 0.22, to: 0.97, d: 14 },
  heal: { id: 703, from: 0.02, to: 0.99, d: 9 },
};

const [clone, out, ...only] = process.argv.slice(2);
if (!clone || !out) throw new Error('usage: node scripts/bake-vfx.mjs <eteru clone> <raw dir> [name ...]');
const root = path.resolve(clone);
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const api = await load('src/api/index.js');
const { createRenderer } = await load('mcp/render/browser.mjs');
fs.mkdirSync(out, { recursive: true });

const renderer = createRenderer({ root, profiles: path.join(root, '.vfx-workspace/profiles'), log: () => {} });
try {
  for (const [name, fx] of Object.entries(EFFECTS)) {
    if (only.length && !only.includes(name)) continue;
    const doc = structuredClone(await api.get(`fx:${fx.id}`, {}));
    if (fx.colors) doc.palette = fx.colors;
    const { resolved, state } = await api.settings(doc, {}, {});
    const span = state.duration / (state.rate * state.energy);
    const times = Array.from({ length: FRAMES }, (_, i) => span * (fx.from + ((fx.to - fx.from) * (i + 0.5)) / FRAMES));
    const frames = await renderer.render({ doc: resolved, settings: { ...state, __distance: fx.d }, times, width: SIZE, height: SIZE, transparent: true });
    fs.writeFileSync(path.join(out, `${name}.rgba`), Buffer.concat(frames.map((f) => Buffer.from(f.data))));
    console.log(name, fx.id, resolved.name, `${span.toFixed(2)}s`);
  }
} finally {
  await renderer.close();
}
