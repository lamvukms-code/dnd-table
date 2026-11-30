import { describe, expect, it } from 'vitest';
import {
  addFaction,
  applyInfluence,
  eldritchInfluence,
  normalizeWorldInfluence,
  relationKey,
  removeFaction,
  undoInfluence,
  WORLD_INFLUENCE_TOTAL,
  zeroSumApply,
  type WorldInfluenceState,
} from './worldInfluence.js';

const sum = (w: WorldInfluenceState) => w.factions.reduce((s, f) => s + f.points, 0);
const pts = (w: WorldInfluenceState) => Object.fromEntries(w.factions.map((f) => [f.id, f.points]));
const meta = { id: 'e1', ts: 1 };

function world(): WorldInfluenceState {
  return normalizeWorldInfluence({
    factions: [
      { id: 'god', name: 'God', color: '#f00', points: 400, eldritch: true },
      { id: 'cult', name: 'Cult', color: '#a00', points: 100, patronId: 'god' },
      { id: 'rebels', name: 'Rebels', color: '#0f0', points: 300 },
      { id: 'crown', name: 'Crown', color: '#00f', points: 200 },
    ],
    relations: { [relationKey('god', 'cult')]: 2, [relationKey('rebels', 'god')]: -2, [relationKey('crown', 'rebels')]: -1 },
  });
}

describe('world influence: a fixed pool shared by factions', () => {
  it('normalizes any seed to the total and drops broken references', () => {
    const w = normalizeWorldInfluence({
      factions: [
        { id: 'a', name: 'A', color: '', points: 1 },
        { id: 'b', name: 'B', color: '', points: 2, patronId: 'nobody' },
        { id: 'a', name: 'dup', color: '', points: 9 },
      ],
      relations: { 'a|zz': -2 },
    });
    expect(sum(w)).toBe(WORLD_INFLUENCE_TOTAL);
    expect(pts(w)).toEqual({ a: 333, b: 667 });
    expect(w.factions[1].patronId).toBeUndefined();
    expect(w.relations).toEqual({});
  });

  it('a gain is taken from everyone else in proportion to what they hold', () => {
    expect(zeroSumApply({ a: 100, b: 600, c: 300 }, { a: 90 })).toEqual({ a: 190, b: 540, c: 270 });
    // a loss is handed out the same way; nobody goes below zero
    expect(zeroSumApply({ a: 50, b: 500, c: 450 }, { a: -80 })).toEqual({ a: 0, b: 526, c: 474 });
  });

  it('player deeds and world events keep the total fixed; the log can undo them', () => {
    let w = world();
    w = applyInfluence(w, { label: 'Phá nghi lễ', kind: 'player', changes: [{ factionId: 'god', delta: -100 }, { factionId: 'rebels', delta: 50 }] }, meta);
    expect(sum(w)).toBe(WORLD_INFLUENCE_TOTAL);
    expect(pts(w).god).toBe(300);
    expect(pts(w).rebels).toBe(350);
    expect(w.log).toHaveLength(1);
    expect(w.log[0].changes.find((c) => c.factionId === 'god')?.delta).toBe(-100);
    w = undoInfluence(w);
    expect(pts(w)).toEqual(pts(world()));
    expect(w.log).toHaveLength(0);
  });

  it('factions with a stance react: rivals claw back a gain, allies are dragged down with a loser', () => {
    const base = world();
    const plain = applyInfluence(base, { label: 'x', kind: 'world', changes: [{ factionId: 'god', delta: 100 }] }, meta);
    const reacted = applyInfluence(base, { label: 'x', kind: 'world', changes: [{ factionId: 'god', delta: 100 }], react: true }, meta);
    expect(sum(reacted)).toBe(WORLD_INFLUENCE_TOTAL);
    // rebels (−2 toward god) win back 20% of the gain from god; the cult (+2) rides it, paid by the others
    expect(pts(reacted).god).toBe(pts(plain).god - 20);
    expect(reacted.log[0].reactions).toEqual(['Rebels phản công God: +20', 'Cult hưởng lây từ God: +20']);
    // the total reaction is capped at reactionPct of the change, however many factions react
    const many = normalizeWorldInfluence({
      factions: ['g', 'r1', 'r2', 'r3', 'r4'].map((id) => ({ id, name: id, color: '', points: 200 })),
      relations: Object.fromEntries(['r1', 'r2', 'r3', 'r4'].map((r) => [relationKey('g', r), -2])),
    });
    const hit = applyInfluence(many, { label: 'z', kind: 'world', changes: [{ factionId: 'g', delta: -60 }], react: true }, meta);
    expect(pts(hit).g).toBe(200 - 60 - 12);
    // the god loses → its servant cult (+2) loses too
    const lost = applyInfluence(base, { label: 'y', kind: 'world', changes: [{ factionId: 'god', delta: -100 }], react: true }, meta);
    const lostPlain = applyInfluence(base, { label: 'y', kind: 'world', changes: [{ factionId: 'god', delta: -100 }] }, meta);
    expect(pts(lost).cult).toBeLessThan(pts(lostPlain).cult);
    expect(sum(lost)).toBe(WORLD_INFLUENCE_TOTAL);
  });

  it('eldritch gauge counts eldritch factions and their servants', () => {
    expect(eldritchInfluence(world())).toBe(500);
  });

  it('adding / removing a faction keeps the total', () => {
    let w = addFaction(world(), { id: 'new', name: 'New', color: '#fff', points: 100 });
    expect(sum(w)).toBe(WORLD_INFLUENCE_TOTAL);
    expect(pts(w).new).toBe(100);
    w = removeFaction(w, 'god');
    expect(sum(w)).toBe(WORLD_INFLUENCE_TOTAL);
    expect(w.factions.find((f) => f.id === 'cult')?.patronId).toBeUndefined();
    expect(Object.keys(w.relations).some((k) => k.includes('god'))).toBe(false);
  });
});
