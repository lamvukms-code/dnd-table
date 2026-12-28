import { describe, expect, it } from 'vitest';
import { initThisRoundCount, reorderInitiative, shuffleInitiative } from './initiativeOrder.js';
import type { InitiativeEntry } from './types.js';

const ent = (id: string, hasGone = false, isActive = false): InitiativeEntry => ({ id, name: id, initiative: 10, isActive, hasGone });

/** Combat on its 3rd turn of the round: c acts now, d still to go, a and b went already. */
function midRound() {
  return { running: true, turnIndex: 2, entries: [ent('c', false, true), ent('d'), ent('a', true), ent('b', true)] };
}

describe('reorderInitiative', () => {
  it('re-derives who still acts this round from the position', () => {
    const init = midRound();
    expect(initThisRoundCount(init)).toBe(2);
    // pull b (already gone) in front of d: b acts again this round, d is pushed to next round
    expect(reorderInitiative(init, ['c', 'b', 'd', 'a'])).toBeNull();
    expect(init.entries.map((e) => `${e.id}${e.hasGone ? '*' : ''}`)).toEqual(['c', 'b', 'd*', 'a*']);
    expect(init.entries[0].isActive).toBe(true);
    expect(init.turnIndex).toBe(2);
  });

  it('rejects stale or partial orders', () => {
    const init = midRound();
    expect(reorderInitiative(init, ['c', 'd', 'a'])).toMatch(/không khớp/);
    expect(reorderInitiative(init, ['c', 'd', 'a', 'a'])).toMatch(/không khớp/);
    expect(reorderInitiative(init, ['c', 'd', 'a', 'x'])).toMatch(/không khớp/);
    expect(init.entries.map((e) => e.id)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('someone else put in front takes the turn now; nobody loses a turn for it', () => {
    const init = midRound();
    expect(reorderInitiative(init, ['d', 'c', 'a', 'b'])).toBeNull();
    expect(init.entries.map((e) => `${e.id}${e.isActive ? '!' : ''}${e.hasGone ? '*' : ''}`)).toEqual(['d!', 'c', 'a*', 'b*']);
    // one that already went, pulled to the front: an extra turn, the others keep theirs
    expect(reorderInitiative(init, ['a', 'd', 'c', 'b'])).toBeNull();
    expect(init.entries.map((e) => `${e.id}${e.isActive ? '!' : ''}${e.hasGone ? '*' : ''}`)).toEqual(['a!', 'd', 'c', 'b*']);
    expect(init.turnIndex).toBe(1);
  });

  it('out of combat applies the order as given', () => {
    const init = { running: false, turnIndex: 0, entries: [ent('a'), ent('b'), ent('c')] };
    expect(reorderInitiative(init, ['c', 'a', 'b'])).toBeNull();
    expect(init.entries.map((e) => e.id)).toEqual(['c', 'a', 'b']);
    expect(init.entries.some((e) => e.hasGone || e.isActive)).toBe(false);
  });
});

describe('shuffleInitiative', () => {
  it('in combat: active stays, nobody gains or loses a turn this round', () => {
    for (let s = 0; s < 20; s++) {
      const init = { running: true, turnIndex: 1, entries: [ent('b', false, true), ent('c'), ent('d'), ent('e'), ent('a', true)] };
      let x = s + 1;
      shuffleInitiative(init, () => ((x = (x * 16807) % 2147483647) / 2147483647));
      expect(init.entries[0].id).toBe('b');
      expect(init.entries.slice(1, 4).map((e) => e.id).sort()).toEqual(['c', 'd', 'e']);
      expect(init.entries[4].id).toBe('a');
      expect(init.entries[4].hasGone).toBe(true);
    }
  });

  it('actually changes the order for some seed', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 30; s++) {
      const init = { running: false, turnIndex: 0, entries: ['a', 'b', 'c', 'd'].map((i) => ent(i)) };
      let x = s + 7;
      shuffleInitiative(init, () => ((x = (x * 48271) % 2147483647) / 2147483647));
      seen.add(init.entries.map((e) => e.id).join(''));
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});
