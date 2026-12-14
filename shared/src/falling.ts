import type { CharacterSheet } from './types.js';
import { activePassives } from './featurePassives.js';
import { classLevelOf } from './rules.js';

/**
 * Falling (SRD 5.2): 1d6 bludgeoning per 10 ft fallen, at most 20d6, and the creature lands
 * prone unless it avoids all the damage. Traits may reduce the damage (by N × character level)
 * or keep the creature on its feet.
 */
export function fallDice(feet: number): number {
  return Math.max(0, Math.min(20, Math.floor(feet / 10)));
}

/** What the sheet's traits change about a fall. `reactionFree`: the creature can still take a
 *  reaction (Monk Slow Fall spends it; `reaction` names it when used, `noReaction` when it couldn't). */
export function fallTraits(
  sheet: CharacterSheet | undefined,
  reactionFree = true,
): { reduce: number; noProne: boolean; why: string[]; reaction?: string; noReaction?: string } {
  if (!sheet) return { reduce: 0, noProne: false, why: [] };
  const out = fallTraitPassives(sheet);
  // Monk 4 Slow Fall: reaction, damage − 5 × Monk level
  const monk = classLevelOf(sheet, 'monk');
  if (monk >= 4) {
    if (reactionFree) {
      out.reduce += 5 * monk;
      out.why.push('Slow Fall');
      return { ...out, reaction: 'Slow Fall' };
    }
    return { ...out, noReaction: 'Slow Fall' };
  }
  return out;
}

function fallTraitPassives(sheet: CharacterSheet): { reduce: number; noProne: boolean; why: string[] } {
  let reduce = 0;
  let noProne = false;
  const why: string[] = [];
  for (const p of activePassives(sheet)) {
    const f = p.passive.fall;
    if (!f) continue;
    const name = p.feature.name.replace(/\s*\(.*\)$/, '');
    if (f.reducePerLevel) reduce += f.reducePerLevel * Math.max(1, sheet.level ?? 1);
    if (f.noProne) noProne = true;
    why.push(name);
  }
  return { reduce, noProne, why };
}

/** Long / high jump distances in feet with a running start (half from standing). */
export function jumpDistances(sheet: CharacterSheet): { long: number; high: number; multiplier: number; why: string[] } {
  const str = sheet.abilities.str;
  const mod = Math.floor((str - 10) / 2);
  let multiplier = 1;
  const why: string[] = [];
  for (const p of activePassives(sheet)) {
    const m = p.passive.jumpMultiplier;
    if (m && m > 1) {
      multiplier *= m;
      why.push(p.feature.name.replace(/\s*\(.*\)$/, ''));
    }
  }
  return { long: str * multiplier, high: Math.max(0, 3 + mod) * multiplier, multiplier, why };
}
