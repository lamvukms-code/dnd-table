import { describe, expect, it } from 'vitest';
import { remapSirindoodlesV2, sheetFromPdfFields, type PdfField } from './importPdfSheet.js';
import { initiativeBonus } from './rules.js';
import { SIRINDOODLES_GEOMETRY } from './sirindoodlesGeometry.js';

let n = 0;
const id = () => `id${++n}`;
const T = (name: string, value: string, page = 0, x = 0, y = 0, w = 60, h = 13): PdfField => ({ name, value, page, x, y, w, h });
const C = (name: string, checked: boolean): PdfField => ({ name, checked, page: 0, x: 0, y: 0, w: 6, h: 6 });

// Minimal Druid sheet in the "Sirindoodles" layout (field numbers as in the printed template).
const fields: PdfField[] = [
  T('Infos 12', 'Testroot'), T('Infos 13', 'Druid Circle of the old way'), T('Infos 4', '3'), T('Infos 15', '+2'),
  T('Infos 20', '14'), T('Infos 21', '15'), T('Infos 22', '16'), T('Infos 23', '10'), T('Infos 24', '16'), T('Infos 25', '10'),
  T('Infos 17', '20'), T('Infos 18', '28'), T('Infos 114', '15'), T('Infos 116', '30'), T('Infos 115', '+2'),
  T('Infos 119', '+2'), T('Infos 120', '+2'), T('Infos 121', '+3'), T('Infos 122', '0'), T('Infos 123', '+5'), T('Infos 124', '0'),
  T('Infos 136', '+5'), T('Infos 139', '_+2'), // Perception, Religion
  C('Check Box 19', true), C('Check Box 22', true),
  T('Infos 71', 'Quarterstaff'), T('Infos 79', '+4'), T('Infos 87', '1d6+2 bludgeoning'),
  T('Infos 93', 'Druidcraft\r\nPoison spray'),
  T('Infos 118', 'Wild Shape\r\nDruidic'),
  T('Infos 113', '15'),
  T('Infos 101048', '4 slot', 2, 87, 490, 21, 9), T('Infos 101050', '2 slot', 2, 87, 265, 21, 9),
  T('Infos 101033', 'Shield Faith', 2, 84, 457, 125, 9), // misspelt Shield of Faith
  T('Infos 101065', 'Barkskin', 2, 84, 241, 125, 9),
  T('Infos 101052', '3 slot', 2, 266, 632, 21, 9), T('Infos 101054', '', 2, 243, 433, 21, 9),
  T('Infos 101080', 'Fireball', 2, 261, 613, 108, 9), T('Infos 101091', 'Slow', 2, 239, 481, 130, 9),
];

describe('sheetFromPdfFields', () => {
  it('rejects PDFs that are not this template', () => {
    expect(sheetFromPdfFields([T('Text1', 'x')], 'o', id)).toBeNull();
  });
  const res = sheetFromPdfFields(fields, 'owner', id)!;
  const s = res.sheet;
  it('reads identity, class, abilities, HP, AC', () => {
    expect(s.name).toBe('Testroot');
    expect(s.className).toBe('Druid');
    expect(s.subclass).toBe('Circle of the old way');
    expect(s.level).toBe(3);
    expect(s.abilities).toEqual({ str: 14, dex: 15, con: 16, int: 10, wis: 16, cha: 10 });
    expect([s.maxHp, s.currentHp, s.armorClass, s.speed]).toEqual([28, 20, 15, 30]);
    expect(s.currency.gp).toBe(15);
  });
  it('never freezes AC via acOverride on import, even when the printed AC implies armor', () => {
    // Printed AC 15 vs DEX 15 (10 + 2 baseline) — used to silently set acOverride: 15 forever.
    expect(s.acOverride).toBeNull();
    expect(res.report.some((r) => r.includes('AC trên PDF ghi 15'))).toBe(true);
  });
  it('infers proficiencies from bonuses / check boxes', () => {
    expect([...s.saveProficiencies].sort()).toEqual(['int', 'wis']); // WIS from the +5 bonus, INT added from the Druid class
    expect(s.skillProficiencies.sort()).toEqual(['perception', 'religion']);
  });
  it('reads attacks and features', () => {
    expect(s.actions[0]).toMatchObject({ name: 'Quarterstaff', attackBonus: 4, damage: '1d6+2', damageType: 'bludgeoning' });
    expect(s.features.map((f) => f.name)).toEqual(['Wild Shape', 'Druidic']);
  });
  it('does not count Alert twice: the printed Initiative already has it', () => {
    const withFeat = (init: string, feat: string) => fields.map((f) => (f.name === 'Infos 115' ? { ...f, value: init } : f.name === 'Infos 118' ? { ...f, value: `Wild Shape\r\n${feat}` } : f));
    const got = (init: string, feat: string) => {
      const sh = sheetFromPdfFields(withFeat(init, feat), 'owner', id)!.sheet;
      return [sh.initiativeMisc, initiativeBonus(sh)];
    };
    expect(got('+4', 'Origin feat Alert: swap')).toEqual([0, 4]); // DEX +2, Alert +2
    expect(got('+4', 'Druidic')).toEqual([2, 4]); // control: a bonus the app does not know stays as a flat one
  });
  it('places spells by level, fuzzy-matching names to the SRD DB', () => {
    const byName = Object.fromEntries(s.spells.map((sp) => [sp.name, sp.level]));
    expect(byName['Druidcraft']).toBe(0);
    expect(byName['Shield of Faith']).toBe(1); // typo "Shield Faith" resolved
    expect(byName['Barkskin']).toBe(2);
    expect(byName['Fireball']).toBe(3);
    expect(byName['Slow']).toBe(3);
  });
  it('derives Druid slots from the class table', () => {
    expect(s.spellSlots.find((x) => x.level === 1)?.max).toBe(4);
    expect(s.spellSlots.find((x) => x.level === 2)?.max).toBe(2);
  });
  it('proficiency bonus always follows level — never the PDF\'s own printed number', () => {
    expect(s.proficiencyBonus).toBe(2); // level 3 → +2, matches the fixture's printed "+2"
    // A player-miscalculated PDF (level 3, but printed PB "+4" as if level 9+) still imports as +2.
    const wrong = fields.map((f) => (f.name === 'Infos 15' ? { ...f, value: '+4' } : f));
    const badSheet = sheetFromPdfFields(wrong, 'owner', id)!.sheet;
    expect(badSheet.level).toBe(3);
    expect(badSheet.proficiencyBonus).toBe(2);
  });
});

describe('newer template revision (fields renumbered +1, boxes moved)', () => {
  // Rebuild every field of the known template with the numbering shifted and each box nudged, then fill a few.
  const shifted: PdfField[] = SIRINDOODLES_GEOMETRY.map(([k, page, x, y, w, h], i) => {
    const num = k.slice(1);
    const isChk = k[0] === 'C';
    const name = isChk ? `Check Box ${num}` : `Infos ${Number(num) + 1}`;
    return { name, page, x: x + (i % 3), y: y - 4 + (i % 5), w, h, ...(isChk ? { checked: false } : { value: '' }) };
  });
  const setByRef = (ref: string, value: string) => {
    const idx = SIRINDOODLES_GEOMETRY.findIndex((g) => g[0] === ref);
    shifted[idx] = { ...shifted[idx], value };
  };
  setByRef('I12', 'Nova'); // name
  setByRef('I13', 'Rogue Thief'); // class
  setByRef('I4', '4'); // level
  ['I20', 'I21', 'I22', 'I23', 'I24', 'I25'].forEach((r, i) => setByRef(r, String([10, 18, 16, 12, 16, 15][i])));
  it('is recognised and maps names back to the known template', () => {
    const re = remapSirindoodlesV2(shifted);
    expect(re).not.toBeNull();
    const byName = new Map(re!.map((f) => [f.name, f]));
    expect(byName.get('Infos 12')?.value).toBe('Nova');
    expect(byName.get('Infos 25')?.value).toBe('15');
  });
  it('imports through the normal path', () => {
    const res = sheetFromPdfFields(shifted, 'o', id)!;
    expect(res.sheet.name).toBe('Nova');
    expect(res.sheet.className).toBe('Rogue');
    expect(res.sheet.abilities).toEqual({ str: 10, dex: 18, con: 16, int: 12, wis: 16, cha: 15 });
    expect(res.sheet.level).toBe(4);
  });
});

describe('sheetFromPdfFields speed', () => {
  const monk = (speed: string) =>
    fields.map((f) => (f.name === 'Infos 13' ? { ...f, value: 'Monk Way of Mercy' } : f.name === 'Infos 116' ? { ...f, value: speed } : f));
  it('stores the base speed when the printed Speed already counts Unarmored Movement', () => {
    const s = sheetFromPdfFields(monk('40'), 'owner', id)!.sheet;
    expect(s.className).toBe('Monk');
    expect(s.speed).toBe(30);
  });
  it('leaves a class with no movement feature alone (control)', () => {
    expect(sheetFromPdfFields(fields, 'owner', id)!.sheet.speed).toBe(30);
  });
});
