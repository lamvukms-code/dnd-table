import { describe, expect, it } from 'vitest';
import { sheetFromPdfFields, type PdfField } from './importPdfSheet.js';
import { fightingStyleBudget } from './fightingStyle.js';

let n = 0;
const id = () => `id${++n}`;
const T = (name: string, value: string): PdfField => ({ name, value, page: 0, x: 0, y: 0, w: 60, h: 13 });

// a fighter as the character-creation page prints it (class, level, abilities, features box)
const sheetOf = (cls: string, level: number, features: string) =>
  sheetFromPdfFields(
    [
      T('Infos 12', 'Test'), T('Infos 13', cls), T('Infos 4', String(level)), T('Infos 15', '+2'),
      T('Infos 20', '16'), T('Infos 21', '14'), T('Infos 22', '14'), T('Infos 23', '10'), T('Infos 24', '12'), T('Infos 25', '8'),
      T('Infos 17', '28'), T('Infos 18', '28'), T('Infos 114', '16'), T('Infos 116', '30'), T('Infos 115', '+2'),
      T('Infos 119', '+5'), T('Infos 101048', ''), // the page's template markers
      T('Infos 118', features),
    ],
    'o',
    id,
  )!.sheet;

describe('Fighting Style from the creation page and its budget', () => {
  it('reads the chosen style and the origin feat as real feats', () => {
    const s = sheetOf('Fighter', 3, 'Fighting Style (Fighter 1): Archery. +2 vào roll tấn công vũ khí tầm xa.\r\nSecond Wind (Fighter 1): x\r\nOrigin feat Savage Attacker: y');
    expect(s.feats.map((f) => [f.name, f.fromFeature])).toEqual([
      ['Archery', 'fighter-fighting-style'],
      ['Savage Attacker', undefined],
    ]);
    expect(fightingStyleBudget(s)).toEqual({ have: 1, slots: 1, over: 0 });
  });

  it('control: the unchosen placeholder line gives no feat', () => {
    const s = sheetOf('Fighter', 1, 'Fighting Style (Fighter 1): Chọn 1 phong cách chiến đấu.');
    expect(s.feats).toEqual([]);
    expect(fightingStyleBudget(s)).toEqual({ have: 0, slots: 1, over: 0 });
  });

  it('counts styles beyond the features as over budget; a class without the feature has 0 slots', () => {
    const f = sheetOf('Fighter', 3, 'Fighting Style (Fighter 1): Dueling.');
    f.feats.push({ id: 'x', name: 'Defense', description: '' }, { id: 'y', name: 'archery', description: '' });
    expect(fightingStyleBudget(f)).toEqual({ have: 3, slots: 1, over: 2 });
    const w = sheetOf('Wizard', 3, '');
    w.feats.push({ id: 'z', name: 'Archery', description: '' });
    expect(fightingStyleBudget(w)).toEqual({ have: 1, slots: 0, over: 1 });
    // Paladin gets it at level 2, not 1
    expect(fightingStyleBudget(sheetOf('Paladin', 1, '')).slots).toBe(0);
    expect(fightingStyleBudget(sheetOf('Paladin', 2, '')).slots).toBe(1);
  });
});
