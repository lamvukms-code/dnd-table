import type { CharacterSheet } from './types.js';
import { activePassives, hasInvocation } from './featurePassives.js';
import { totalLevelOf } from './rules.js';

/**
 * Pact eyes: a Warlock patron that trades spellcasting for floating eyes. Each unspent Pact Magic slot is an
 * eye; an eye holds a few shots (the cantrip tier: 1 / 2 / 3 / 4), a Reload fills them all, and one eye at a
 * time fires every shot it holds as separate beams. Sacrificing an eye spends its Pact Magic slot.
 * The shots each eye holds live in `sheet.pactEyeAmmo` (one entry per eye still there).
 */

/** Does the sheet fight with pact eyes (a feature passive `pactEyes`)? */
export function pactEyesOn(sheet: CharacterSheet): boolean {
  return activePassives(sheet).some((p) => p.passive.pactEyes);
}

/** Eyes still there: the unspent Pact Magic slots. */
export function eyeCount(sheet: CharacterSheet): number {
  const p = sheet.pactSlots;
  return p ? Math.max(0, p.max - p.used) : 0;
}

/** Shots an eye holds when loaded: the cantrip tier. */
export function eyeShots(sheet: CharacterSheet): number {
  const l = totalLevelOf(sheet);
  return l >= 17 ? 4 : l >= 11 ? 3 : l >= 5 ? 2 : 1;
}

/** Shots in each eye still there (missing entries are empty eyes; lost eyes drop the emptiest first). */
export function eyeAmmo(sheet: CharacterSheet): number[] {
  const n = eyeCount(sheet);
  const max = eyeShots(sheet);
  const a = (sheet.pactEyeAmmo ?? []).map((x) => Math.max(0, Math.min(max, Math.floor(x) || 0)));
  a.sort((x, y) => y - x);
  while (a.length < n) a.push(0);
  return a.slice(0, n);
}

/** Reload: every eye full. */
export function reloadEyes(sheet: CharacterSheet): Partial<CharacterSheet> {
  return { pactEyeAmmo: Array(eyeCount(sheet)).fill(eyeShots(sheet)) };
}

/** One eye fires all it holds: how many beams, and the sheet after. `one`: a single shot (a reaction). */
export function fireEye(sheet: CharacterSheet, one = false): { beams: number; patch: Partial<CharacterSheet> } | string {
  const a = eyeAmmo(sheet);
  if (!a.length) return 'không còn con mắt nào (đã hy sinh hết)';
  if (!a[0]) return 'mọi mắt đều rỗng: Nạp đạn trước';
  const beams = one ? 1 : a[0];
  const next = [...a];
  next[0] -= beams;
  return { beams, patch: { pactEyeAmmo: next } };
}

/** Sacrifice an eye: spend its Pact Magic slot (the emptiest eye goes). */
export function sacrificeEye(sheet: CharacterSheet): Partial<CharacterSheet> | string {
  const p = sheet.pactSlots;
  if (!p || eyeCount(sheet) <= 0) return 'không còn con mắt nào để hy sinh';
  const a = eyeAmmo(sheet);
  a.pop();
  return { pactSlots: { ...p, used: p.used + 1 }, pactEyeAmmo: a };
}

/** Damage of one beam: 1d12 necrotic, + CHA with Agonizing Blast (the beam counts as a damaging cantrip). */
export function eyeBeamDice(sheet: CharacterSheet): string {
  if (!hasInvocation(sheet, 'Agonizing Blast')) return '1d12';
  const cha = Math.floor((sheet.abilities.cha - 10) / 2);
  return cha ? `1d12${cha > 0 ? '+' : ''}${cha}` : '1d12';
}
