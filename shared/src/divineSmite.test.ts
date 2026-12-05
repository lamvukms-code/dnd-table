import { describe, expect, it } from 'vitest';
import { armedSmite, armSmite, disarmSmite, hasDivineSmite, smiteSlotLevels, SMITE_FREE_KEY } from './divineSmite.js';
import type { CharacterSheet } from './types.js';

const pal = (lvl = 5) =>
  ({
    level: lvl,
    className: 'Paladin',
    classes: [{ name: 'Paladin', level: lvl }],
    spellSlots: [
      { level: 1, max: 4, used: 0 },
      { level: 2, max: 2, used: 2 },
    ],
    damageRiders: [],
    subclassUses: {},
  }) as unknown as CharacterSheet;

describe('Divine Smite', () => {
  it('paladin 2+ only', () => {
    expect(hasDivineSmite(pal(1))).toBe(false);
    expect(hasDivineSmite(pal(2))).toBe(true);
  });
  it('spends a slot of the chosen level, scales dice, refunds on disarm', () => {
    const s = armSmite(pal(), 1)!;
    expect(s.spellSlots[0].used).toBe(1);
    expect(armedSmite(s)).toMatchObject({ dice: '2d8', type: 'radiant', scope: 'melee', once: true, spent: 1 });
    expect(armSmite(pal(), 2)).toBeUndefined(); // no level-2 slot left
    expect(smiteSlotLevels(pal())).toEqual([1]);
    const back = disarmSmite(s);
    expect(back.spellSlots[0].used).toBe(0);
    expect(armedSmite(back)).toBeUndefined();
  });
  it('re-arming at another level refunds the first slot', () => {
    const p = pal();
    p.spellSlots[1].used = 0;
    const s = armSmite(armSmite(p, 1)!, 2)!;
    expect(s.spellSlots.map((x) => x.used)).toEqual([0, 1]);
    expect(armedSmite(s)?.dice).toBe('3d8');
  });
  it('one free cast per long rest', () => {
    const s = armSmite(pal(), 'free')!;
    expect(s.subclassUses?.[SMITE_FREE_KEY]).toBe(1);
    expect(s.spellSlots[0].used).toBe(0);
    expect(armSmite({ ...s, damageRiders: [] }, 'free')).toBeUndefined();
    expect(disarmSmite(s).subclassUses?.[SMITE_FREE_KEY]).toBeUndefined();
  });
  it('a rolled (switched-off) smite is gone with no refund', () => {
    const s = armSmite(pal(), 1)!;
    const rolled = { ...s, damageRiders: s.damageRiders.map((r) => ({ ...r, enabled: false })) };
    const d = disarmSmite(rolled);
    expect(d.damageRiders).toEqual([]);
    expect(d.spellSlots[0].used).toBe(1);
  });
});
