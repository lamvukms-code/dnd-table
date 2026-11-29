import { afterAll, describe, expect, it } from 'vitest';
import { allWeapons, itemMastery, masterySlots, registerCustomWeapons, weaponByKind, weaponInfo } from './weaponMastery.js';
import { sheetFromPdfFields, type PdfField } from './importPdfSheet.js';
import { blankSheetForTests } from './visibility.testutil.js';
import type { InventoryItem } from './types.js';

const gun = (name: string): InventoryItem => ({ id: name, name, type: 'weapon', quantity: 1, weight: 0, equipped: true, notes: '' });

describe('campaign weapons and Weapon Mastery', () => {
  afterAll(() => registerCustomWeapons([]));

  it('control: before registering, a setting gun has no mastery; the SRD Pistol is Vex', () => {
    registerCustomWeapons([]);
    expect(weaponInfo(gun('Long Gun'))).toBeUndefined();
    expect(weaponByKind('pistol')?.mastery).toBe('vex');
  });

  it('registered weapons get props and mastery; a same-named one replaces the SRD entry', () => {
    registerCustomWeapons([
      { name: 'Long Gun', props: ['ammunition', 'two-handed'], mastery: 'slow', note: 'homebrew' },
      { name: 'Pistol', props: ['ammunition'], mastery: 'sap' },
      { name: 'Broken', mastery: 'nonsense' as never },
    ]);
    expect(weaponInfo(gun('Silvered Long Gun'))?.mastery).toBe('slow');
    expect(weaponByKind('pistol')?.mastery).toBe('sap');
    expect(weaponByKind('pistol')?.props).not.toContain('loading');
    expect(weaponByKind('broken')).toBeUndefined();
    expect(allWeapons().filter((w) => w.kind === 'pistol')).toHaveLength(1);
    expect(weaponByKind('longsword')?.mastery).toBe('sap');

    const s = Object.assign(blankSheetForTests('o', 'F'), { className: 'Fighter', level: 3, classes: [{ name: 'Fighter', level: 3 }] });
    expect(masterySlots(s)).toBe(3);
    expect(itemMastery(s, gun('Long Gun'))).toBeUndefined(); // not chosen yet
    s.weaponMasteries = ['long gun'];
    expect(itemMastery(s, gun('Long Gun'))).toBe('slow');
  });

  it('the creation page line "Weapon Mastery (Fighter 1): …" fills weaponMasteries', () => {
    registerCustomWeapons([{ name: 'Long Gun', mastery: 'slow' }]);
    const T = (name: string, value: string): PdfField => ({ name, value, page: 0, x: 0, y: 0, w: 60, h: 13 });
    const res = sheetFromPdfFields(
      [
        T('Infos 12', 'T'), T('Infos 13', 'Fighter'), T('Infos 4', '3'), T('Infos 20', '16'), T('Infos 119', '+5'), T('Infos 101048', ''),
        T('Infos 118', 'Weapon Mastery (Fighter 1): Longsword (Sap), Long Gun (Slow), Nothing (Vex)'),
      ],
      'o',
      () => Math.random().toString(36).slice(2),
    )!;
    expect(res.sheet.weaponMasteries).toEqual(['longsword', 'long gun']);
  });
});
