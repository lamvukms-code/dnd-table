import { describe, expect, it } from 'vitest';
import { featureActionBlocked } from './featurePassives.js';
import { blankSheetForTests } from './visibility.testutil.js';
import type { CharacterSheet } from './types.js';

const sheet = (extra: Partial<CharacterSheet> = {}) => Object.assign(blankSheetForTests('s', 't'), { currentHp: 20, maxHp: 20 }, extra) as CharacterSheet;

describe('featureActionBlocked', () => {
  it('no conditions: usable', () => {
    expect(featureActionBlocked({ kind: 'aoe' }, sheet(), [])).toBeNull();
  });
  it('rage and a counter threshold must both hold', () => {
    const a = { kind: 'aoe' as const, whileRaging: true, whileCounter: { id: 'mass', min: 4, label: 'Mass' } };
    expect(featureActionBlocked(a, sheet(), [])).toContain('Rage');
    expect(featureActionBlocked(a, sheet({ raging: true, featureCounters: { mass: 3 } }), [])).toContain('Mass ≥ 4 (đang 3)');
    expect(featureActionBlocked(a, sheet({ raging: true, featureCounters: { mass: 4 } }), [])).toBeNull();
  });
  it('a dance effect on the token', () => {
    const a = { kind: 'damage' as const, whileEffect: ['Dance'] };
    expect(featureActionBlocked(a, sheet(), [])).toContain('Dance');
    expect(featureActionBlocked(a, sheet(), [{ id: 'e', name: 'Dance' }])).toBeNull();
  });
  it('a form: needed to use, but turning the form off is always allowed', () => {
    expect(featureActionBlocked({ kind: 'aoe', whileForm: 'Star' }, sheet(), [])).toContain('Star');
    expect(featureActionBlocked({ kind: 'aoe', whileForm: 'Star' }, sheet({ activeForm: 'Star' }), [])).toBeNull();
    const on = { kind: 'form' as const, form: 'Star', whileRaging: true };
    expect(featureActionBlocked(on, sheet(), [])).toContain('Rage');
    expect(featureActionBlocked(on, sheet({ activeForm: 'Star' }), [])).toBeNull();
  });
  it('at 0 HP only, not when dead', () => {
    const a = { kind: 'effect' as const, atZeroHp: true };
    expect(featureActionBlocked(a, sheet(), [])).toContain('0 HP');
    expect(featureActionBlocked(a, sheet({ currentHp: 0 }), [])).toBeNull();
    expect(featureActionBlocked(a, sheet({ currentHp: 0, deathSaves: { success: 0, fail: 3, dead: true } as never }), [])).toContain('0 HP');
  });
});
