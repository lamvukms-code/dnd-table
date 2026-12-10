import type { Ability, DamagePart } from './types.js';
import { abilityMod } from './rules.js';

/** "1d8+3+1d6-1" → its dice terms and the sum of its flat numbers; null when it holds anything else. */
function splitFlat(dice: string): { dice: string[]; flat: number } | null {
  const terms = dice.replace(/\s+/g, '').match(/[+-]?[^+-]+/g);
  if (!terms) return null;
  const out: string[] = [];
  let flat = 0;
  for (const t of terms) {
    if (/^[+-]?\d*d\d+$/i.test(t)) out.push(t);
    else if (/^[+-]?\d+$/.test(t)) flat += Number(t);
    else return null;
  }
  return { dice: out, flat };
}

/** The flat bonus of a damage notation ("2d6+4" → 4). */
export function flatDamageBonus(dice: string): number {
  return splitFlat(dice)?.flat ?? 0;
}

/** The notation with `n` taken off its flat bonus ("1d8+5", 3 → "1d8+2"; "4", 3 → "1"). */
export function lowerFlatBonus(dice: string, n: number): string {
  const s = splitFlat(dice);
  if (!s || !n) return dice;
  const flat = s.flat - n;
  const head = s.dice.map((d, i) => (i === 0 ? d.replace(/^\+/, '') : /^[+-]/.test(d) ? d : `+${d}`)).join('');
  if (!head) return String(Math.max(0, flat));
  return flat === 0 ? head : flat > 0 ? `${head}+${flat}` : `${head}${flat}`;
}

/**
 * Weakened: an attack's damage loses the attacker's ability modifier. The first part carries it:
 * `abilityBonus` when the sheet knows it, else (a stat block) the flat bonus when it equals the
 * STR or DEX modifier. Returns the parts and how much was taken off (0 = nothing to take).
 * Safe to run twice: a part already lowered carries `abilityBonus: 0`.
 */
export function weakenDamageParts(parts: DamagePart[], abilities?: Partial<Record<Ability, number>>): { parts: DamagePart[]; removed: number } {
  const [first, ...rest] = parts;
  if (!first) return { parts, removed: 0 };
  let n = first.abilityBonus;
  if (n == null && abilities) {
    const k = flatDamageBonus(first.dice);
    const mods = (['str', 'dex'] as Ability[]).map((a) => (abilities[a] != null ? abilityMod(abilities[a]!) : null));
    if (k > 0 && mods.includes(k)) n = k;
  }
  if (!n || n <= 0) return { parts, removed: 0 };
  return { parts: [{ ...first, dice: lowerFlatBonus(first.dice, n), abilityBonus: 0 }, ...rest], removed: n };
}
