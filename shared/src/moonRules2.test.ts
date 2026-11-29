import { afterAll, describe, expect, it } from 'vitest';
import { moonCheckBonus, moonDarkvision, moonInitiativeDisadvantage, moonLight, moonMadnessSave, moonRollPenalty, registerMoonRules } from './moonRules.js';

registerMoonRules({
  moons: {
    void: { vision: { noDarkvision: true, dimIsDark: true }, madness: { saves: [{ who: {}, mode: 'disadvantage', unlessLight: 'bright' }] } },
    crown: { vision: { brighten: true } },
    snow: { checkBonus: [{ who: { pc: true }, skill: 'perception', amount: -10 }], madness: { ability: 'con', autoPassIfResists: 'cold' } },
    tar: { initiativeDisadvantageInDark: true },
  },
});
afterAll(() => registerMoonRules({}));
const pc = { sheet: { level: 3, proficiencyBonus: 2, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } };
const beast = { statblock: { meta: 'Medium beast', cr: '1', proficiencyBonus: 2, abilities: { str: 10, dex: 10, con: 10, int: 2, wis: 10, cha: 5 } } };

describe('moon rules, second batch', () => {
  it('light and darkvision', () => {
    expect(moonLight('void', 'dim')).toBe('dark');
    expect(moonLight('void', 'bright')).toBe('bright');
    expect(moonLight('crown', 'dark')).toBe('dim');
    expect(moonLight('crown', 'dim')).toBe('bright');
    expect(moonLight(null, 'dim')).toBe('dim');
    expect(moonDarkvision('void', 60)).toBe(0);
    expect(moonDarkvision('crown', 60)).toBe(60);
  });

  it('bane only in its light; initiative in the dark', () => {
    const fx = [{ id: 'x', name: '🌕 G', rollPenalty: { dice: '1d4', scopes: ['attack' as const], light: 'moon' as const } }];
    expect(moonRollPenalty(fx, 'moon', 'attack')?.dice).toBe('1d4');
    expect(moonRollPenalty(fx, 'bright', 'attack')).toBeNull();
    expect(moonRollPenalty(fx, 'moon', 'save')).toBeNull();
    expect(moonInitiativeDisadvantage('tar', 'dark')).toBe(true);
    expect(moonInitiativeDisadvantage('tar', 'bright')).toBe(false);
  });

  it('check bonus for characters only; madness saves', () => {
    expect(moonCheckBonus('snow', 'perception', pc)?.amount).toBe(-10);
    expect(moonCheckBonus('snow', 'perception', beast)).toBeNull();
    expect(moonMadnessSave('void', pc, 'dim').mode).toBe('disadvantage');
    expect(moonMadnessSave('void', pc, 'bright').mode).toBe('normal');
    expect(moonMadnessSave('snow', beast, 'dim', ['cold'])).toMatchObject({ ability: 'con', autoPass: 'kháng cold' });
    expect(moonMadnessSave('snow', beast, 'dim', []).autoPass).toBeUndefined();
  });
});
