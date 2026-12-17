import { describe, expect, it } from 'vitest';
import { externalRollResult, natMoment, type RollLogEntry } from './index.js';

const known = {
  tokens: [
    { id: 'k', label: 'Kael' },
    { id: 'g', label: 'Goblin' },
    { id: 'p', label: 'Sói', controllerId: 'u1' },
  ],
  sheets: [{ name: 'Kael', tokenId: 'k' }, { name: 'Mira' }],
};
const roll = (label: string, d20: number, o: Partial<RollLogEntry> = {}): RollLogEntry => ({
  id: 'r1', ts: 0, actorId: 'a', actorName: 'A', label, result: externalRollResult('1d20+5', { total: d20 + 5, faces: [d20], d20Natural: d20 }), ...o,
});
const atk = (from: string, crit = false) => ({ fx: { from }, attack: { targetName: 'x', hit: crit, crit, fumble: false } });

describe('natMoment', () => {
  it('only a natural 20 or 1 is a moment', () => {
    for (const n of [2, 10, 19]) expect(natMoment(roll('Kael · Stealth', n), known)).toBeNull();
    expect(natMoment(roll('Fireball', 1, { result: externalRollResult('1d6', { total: 1, faces: [1] }) }), known)).toBeNull();
    expect(natMoment(roll('x', 1, { result: externalRollResult('1d200', { total: 1, faces: [1] }) }), known)).toBeNull();
  });
  it('tells characters from creatures by the attacker', () => {
    expect(natMoment(roll('Longsword', 20, atk('k', true)), known)).toMatchObject({ mood: 'triumph', who: 'Kael', what: 'Longsword', line: 'Chí mạng!' });
    expect(natMoment(roll('Scimitar', 20, atk('g', true)), known)).toMatchObject({ mood: 'menace', who: 'Goblin' });
    expect(natMoment(roll('Longsword', 1, atk('k')), known)?.mood).toBe('blunder');
    expect(natMoment(roll('Scimitar', 1, atk('g')), known)?.mood).toBe('gift');
    expect(natMoment(roll('Bite', 1, atk('p')), known)?.mood).toBe('blunder'); // a pet someone controls
  });
  it('reads who rolled from the label of checks and saves', () => {
    expect(natMoment(roll('Mira · Arcana (lợi thế)', 20), known)).toMatchObject({ mood: 'triumph', who: 'Mira', what: 'Arcana' });
    const save = { result: externalRollResult('1d20+2', { total: 3, faces: [1] }) }; // no d20 field, as the server sends saves
    expect(natMoment(roll('Fireball → Goblin: DEX cứu 3 vs DC 14 — trượt', 1, save), known)).toMatchObject({ mood: 'gift', who: 'Goblin', what: 'cứu DEX' });
  });
  it('a 1 on a death save is no joke, a 20 gets up', () => {
    const ds = (n: number) => roll(`☠ Kael: death save ${n} — x`, n, { result: externalRollResult('1d20', { total: n, faces: [n] }) });
    expect(natMoment(ds(1), known)).toMatchObject({ mood: 'grave', who: 'Kael', what: 'death save' });
    expect(natMoment(ds(20), known)).toMatchObject({ mood: 'triumph', line: 'Đứng dậy!' });
  });
  it('an attacker this viewer cannot see is not named', () => {
    expect(natMoment(roll('Claw', 20, atk('hidden')), known)?.who).toBe('');
  });
});
