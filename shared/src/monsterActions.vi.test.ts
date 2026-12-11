import { describe, expect, it } from 'vitest';
import { failCondition, halfOnSave, multiattackOptions, parseMultiattack } from './monsterActions.js';
import type { SheetAction } from './types.js';

const act = (id: string, name: string, attackBonus?: number): SheetAction => ({ id, name, actionType: 'action', attackBonus, damage: '1d6', source: 'manual' }) as SheetAction;
const steps = (d: string, a: SheetAction[]) => parseMultiattack(d, a).map((s) => `${s.count}×${s.name}`);

describe('parseMultiattack (Vietnamese)', () => {
  it('reads counts and names', () => {
    expect(steps('Hai đòn Nắm đấm.', [act('m', 'Multiattack'), act('n', 'Nắm đấm', 5)])).toEqual(['2×Nắm đấm']);
    expect(steps('Một đòn Bite và một đòn Claws.', [act('b', 'Bite', 5), act('c', 'Claws', 5)])).toEqual(['1×Bite', '1×Claws']);
    expect(steps('Nó đánh hai đòn Greatsword.', [act('g', 'Greatsword', 7)])).toEqual(['2×Greatsword']);
    expect(steps('Bắn 1 phát Crossbow và đánh 1 đòn Mace.', [act('c', 'Crossbow', 5), act('m', 'Mace', 4)])).toEqual(['1×Crossbow', '1×Mace']);
  });
  it('matches a short name to a longer action name, longest name first', () => {
    expect(steps('Hai đòn Longsword; một trong hai có thể thay bằng Smite.', [act('l', 'Longsword bạc', 4), act('s', 'Smite', 4)])).toEqual(['2×Longsword bạc']);
    expect(steps('Một đòn Rending Claw và hai đòn Bite.', [act('t', 'Bite', 10), act('d', 'Rending Claw', 10), act('x', 'Rending', 10)])).toEqual(['1×Rending Claw', '2×Bite']);
  });
  it('skips conditional and swap clauses', () => {
    expect(steps('Hai đòn rìu. Nếu đang cầm khiên, thêm một đòn khiên.', [act('l', 'Rìu (hai tay)', 7), act('s', 'Khiên', 7)])).toEqual(['2×Rìu (hai tay)']);
  });
  it('control: unknown attack names and non-attacks resolve to nothing', () => {
    expect(steps('Hai đòn Rìu.', [act('k', 'Kiếm', 5)])).toEqual([]);
    expect(steps('Hai đòn Hô lính.', [act('h', 'Hô lính')])).toEqual([]);
  });
  it('still reads English', () => {
    expect(steps('The beast makes two Claw attacks.', [act('c', 'Claw', 5)])).toEqual(['2×Claw']);
  });
});

describe('multiattackOptions (Vietnamese swaps)', () => {
  it('reads "thay bằng X"', () => {
    const a = [act('m', 'Multiattack'), act('l', 'Longsword', 4), act('s', 'Grab', 4), act('k', 'Fire Breath (Recharge 5–6)')];
    expect(multiattackOptions('Hai đòn Longsword; một trong hai có thể thay bằng Grab.', a).swaps.map((x) => x.name)).toEqual(['Grab']);
    expect(multiattackOptions('Một đòn Longsword. Có thể thay cả ba bằng Fire Breath nếu Fire Breath đã sẵn.', a).swaps.map((x) => x.name)).toEqual(['Fire Breath (Recharge 5–6)']);
  });
});

describe('failCondition (Vietnamese)', () => {
  it('reads the condition in the failure clause', () => {
    expect(failCondition('Hit: 22 (3d10+6). Mục tiêu: Strength save DC 17, trượt thì prone và restrained trong bùn.')).toBe('prone');
    expect(failCondition('Mỗi sinh vật: Dexterity save DC 16, trượt nhận 18 (4d8) necrotic và restrained tới cuối lượt; thành công nửa sát thương.')).toBe('restrained');
    expect(failCondition('Wisdom save DC 13. Trượt: bị mê hoặc 1 phút. Thành công: không bị gì.')).toBe('charmed');
    expect(failCondition('CON save DC 12, nếu trượt thì trúng độc tới hết lượt kế tiếp.')).toBe('poisoned');
  });
  it('control: conditions outside the failure clause, or none, give nothing', () => {
    expect(failCondition('Kẻ đang prone bị bất lợi. Wisdom save DC 16. Trượt: 27 (6d8) psychic. Thành công: nửa sát thương, không bị restrained.')).toBeUndefined();
    expect(failCondition('Constitution save DC 15, trượt thì nhận 1 điểm Mệt.')).toBeUndefined();
  });
  it('English still wins when present', () => {
    expect(failCondition('must succeed on a DC 13 Strength saving throw or be knocked prone.')).toBe('prone');
  });
});

describe('halfOnSave', () => {
  it('reads English and Vietnamese', () => {
    expect(halfOnSave('Success: Half damage.')).toBe(true);
    expect(halfOnSave('Trượt: 27 (6d8) psychic. Thành công: nửa sát thương, không bị kéo.')).toBe(true);
    expect(halfOnSave('trượt nhận 18 (4d8) necrotic; thành công nửa sát thương.')).toBe(true);
  });
  it('control: no half damage on a success', () => {
    expect(halfOnSave('Trượt: 27 (6d8) psychic. Thành công: không bị gì.')).toBe(false);
    expect(halfOnSave('Trượt: mất nửa speed.')).toBe(false);
  });
});
