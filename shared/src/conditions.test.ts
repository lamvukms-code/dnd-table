import { describe, expect, it } from 'vitest';
import { conditionRollMode, grappledAttackDisadvantage, moveBlockedBy, walkSpeed } from './rules.js';
import type { ActiveEffect, ConditionType } from './types.js';

const fx = (condition: ConditionType, extra: Partial<ActiveEffect> = {}): ActiveEffect => ({ id: condition, name: condition, condition, ...extra }) as ActiveEffect;

describe('conditions: movement', () => {
  it('Speed 0 for grappled / restrained / paralyzed / petrified / unconscious; prone halves; none = full (control)', () => {
    for (const c of ['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious'] as ConditionType[]) {
      expect(walkSpeed(30, undefined, [c])).toBe(0);
      expect(moveBlockedBy({ effects: [fx(c)] })).toBeTruthy();
    }
    expect(walkSpeed(30, undefined, ['prone'])).toBe(15);
    expect(walkSpeed(35, undefined, ['prone'])).toBe(15); // rounded down to a 5-ft square
    expect(walkSpeed(30, undefined, [])).toBe(30);
    expect(walkSpeed(30, undefined, ['poisoned', 'frightened'])).toBe(30);
    expect(moveBlockedBy({ effects: [fx('stunned')] })).toBeNull(); // 2024 Stunned doesn't zero speed
    expect(walkSpeed(30, undefined, true)).toBe(0); // legacy "held" flag still works
  });
});

describe('conditions: own d20 tests', () => {
  it('poisoned / frightened checks at disadvantage; restrained DEX save at disadvantage; stunned STR/DEX saves fail', () => {
    expect(conditionRollMode(['poisoned'], 'check').mode).toBe('disadvantage');
    expect(conditionRollMode(['frightened'], 'check').mode).toBe('disadvantage');
    expect(conditionRollMode(['restrained'], 'save', 'dex').mode).toBe('disadvantage');
    expect(conditionRollMode(['restrained'], 'save', 'wis').mode).toBe('normal');
    expect(conditionRollMode(['stunned'], 'save', 'dex').autoFail).toBeTruthy();
    expect(conditionRollMode(['unconscious'], 'save', 'str').autoFail).toBeTruthy();
    expect(conditionRollMode(['stunned'], 'save', 'con').autoFail).toBeUndefined(); // only STR / DEX
    expect(conditionRollMode([], 'check')).toEqual({ mode: 'normal', reasons: [] });
  });

  it('a grappled attacker has disadvantage against anyone but the grappler', () => {
    const atk = { effects: [fx('grappled', { sourceTokenId: 'orc' })] };
    expect(grappledAttackDisadvantage(atk, { id: 'goblin' }, [])).toBe(true);
    expect(grappledAttackDisadvantage(atk, { id: 'orc' }, [])).toBe(false);
    // grappled by a PC (sheet source): resolve the sheet's token
    const byPc = { effects: [fx('grappled', { sourceSheetId: 's1' })] };
    expect(grappledAttackDisadvantage(byPc, { id: 'tk1' }, [{ id: 's1', tokenId: 'tk1' }])).toBe(false);
    expect(grappledAttackDisadvantage({ effects: [] }, { id: 'goblin' }, [])).toBe(false);
  });
});
