import type { CharacterSheet, Feat } from './types.js';
import { SRD_FEATS_DRAFT, type FeatDef } from './feats.draft.js';
import { derivedClassFeatures } from './classFeatures.js';

/** The Fighting Style feats (SRD 5.2.1), the only feats a Fighting Style feature can give. */
export const FIGHTING_STYLE_FEATS: FeatDef[] = SRD_FEATS_DRAFT.filter((f) => f.category === 'fighting-style');

export function fightingStyleDef(name: string): FeatDef | undefined {
  const n = name.trim().toLowerCase();
  return FIGHTING_STYLE_FEATS.find((f) => f.name.toLowerCase() === n);
}

/** The sheet's Fighting Style features (Fighter 1, Paladin 2, Ranger 2…): one style each. */
export function fightingStyleFeatures(sheet: CharacterSheet): { id: string; name: string; class: string; level: number }[] {
  return derivedClassFeatures(sheet).filter((f) => f.id.endsWith('-fighting-style'));
}

/** The Fighting Style feats on the sheet, wherever they came from. */
export function fightingStyleFeatsOf(sheet: CharacterSheet): Feat[] {
  return sheet.feats.filter((f) => !!fightingStyleDef(f.name));
}

/**
 * How many Fighting Style feats the sheet holds against how many its features allow. Extra ones
 * are legal only as a feat taken at an Ability Score Improvement level, which the app doesn't
 * track, so the DM decides (`over` > 0 → show a warning, players can't add more).
 */
export function fightingStyleBudget(sheet: CharacterSheet): { have: number; slots: number; over: number } {
  const have = fightingStyleFeatsOf(sheet).length;
  const slots = fightingStyleFeatures(sheet).length;
  return { have, slots, over: Math.max(0, have - slots) };
}
