import { afterAll, describe, expect, it } from 'vitest';
import { moonActionsFor, moonCheckMode, moonDc, moonMechanicsFor, moonSpeed, moonWhoMatches, registerMoonRules, traitOf } from './moonRules.js';

registerMoonRules({
  traitTable: [
    { maxCr: 2, dc: 10, dice: '1d4' },
    { maxCr: 6, dc: 11, dice: '2d6' },
    { maxCr: 999, dc: 15, dice: '7d6' },
  ],
  moons: {
    a: {
      mechanics: [
        { who: { monster: true }, name: 'heat', hitExtra: { amount: 'cr', type: 'fire', meleeOnly: true } },
        { who: { monster: true, types: ['beast'] }, name: 'hunt', attackAdvantageVs: 'frightened' },
      ],
      actions: [{ who: { monster: true, types: ['beast'] }, name: 'Charge', actionType: 'other', description: 'DC {dc} Strength saving throw. Failure: {damage} damage.', save: { ability: 'str', dc: 'trait+str' }, damage: [{ amount: 'trait', type: 'fire' }] }],
      checkModes: [{ who: {}, skill: 'stealth', mode: 'advantage' }],
      speedHalfInDark: true,
    },
  },
});
afterAll(() => registerMoonRules({}));

const beast = { statblock: { meta: 'Large beast, unaligned', cr: '5', proficiencyBonus: 3, abilities: { str: 18, dex: 10, con: 10, int: 2, wis: 10, cha: 5 } } };
const pc = { sheet: { level: 3, proficiencyBonus: 2, abilities: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 } } };

describe('moon rules engine', () => {
  it('trait table, DC with an ability modifier', () => {
    expect(traitOf(0.5)).toEqual({ dc: 10, dice: '1d4' });
    expect(traitOf(5)).toEqual({ dc: 11, dice: '2d6' });
    expect(moonDc('trait+str', beast)).toBe(15);
  });

  it('who: monsters / types / CR / who sees', () => {
    expect(moonWhoMatches({ monster: true }, beast)).toBe(true);
    expect(moonWhoMatches({ monster: true }, pc)).toBe(false);
    expect(moonWhoMatches({ types: ['humanoid'] }, pc)).toBe(true); // characters count as humanoid
    expect(moonWhoMatches({ maxCr: 4 }, beast)).toBe(false);
    expect(moonWhoMatches({ sees: { minInt: 16, aboveLevelOrCr: 4 } }, pc)).toBe(true); // INT 16
    expect(moonWhoMatches({ sees: { minInt: 16, aboveLevelOrCr: 4 } }, { sheet: { ...pc.sheet, abilities: { ...pc.sheet.abilities, int: 12 } } })).toBe(false);
  });

  it('mechanics and actions for matching monsters; control: another moon gives none', () => {
    expect(moonMechanicsFor('a', beast)).toEqual([
      { kind: 'hitExtraDamage', dice: '5', type: 'fire', meleeOnly: true, from: '🌕 heat' },
      { kind: 'attackAdvantage', when: ['targetCondition:frightened'], from: '🌕 hunt' },
    ]);
    const [act] = moonActionsFor('a', beast);
    expect(act.save).toEqual({ ability: 'str', dc: 15 });
    expect(act.damage).toBe('2d6');
    expect(act.description).toBe('DC 15 Strength saving throw. Failure: 2d6 fire damage.');
    expect(moonMechanicsFor('b', beast)).toEqual([]);
  });

  it('speed in the dark and check modes', () => {
    expect(moonSpeed(30, 'a', [], 'dim')).toBe(15);
    expect(moonSpeed(30, 'a', [], 'bright')).toBe(30);
    expect(moonSpeed(30, null, [{ id: 'x', name: 'x', speedHalf: true }], 'bright')).toBe(15);
    expect(moonCheckMode('a', 'stealth', pc)?.mode).toBe('advantage');
    expect(moonCheckMode('a', 'perception', pc)).toBeNull();
  });
});
