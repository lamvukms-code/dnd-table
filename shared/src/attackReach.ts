import type { AttackRange, Token } from './types.js';
import { edgeFeet, tokenSpan } from './opportunity.js';
import { parseRangeFeet, weaponRangePair } from './rules.js';

/**
 * Is the target within reach / range of this attack? 5e: a melee attack needs the target within the
 * attacker's reach (5 ft, 10 ft with a Reach weapon or a stat block "reach 10 ft"); a ranged weapon
 * attack can't go past its long range; a spell attack can't go past the spell's range.
 */
export interface AttackReachInput {
  attackRange: AttackRange;
  attackKind?: 'weapon' | 'spell';
  /** "5 ft", "reach 10 ft", "80/320 ft", "120 ft", or a stat-block description ("… reach 5 ft. …"). */
  rangeText?: string;
  /** Melee reach of a weapon row (10 with the Reach property); wins over `rangeText` for melee. */
  reachFeet?: number;
  /** Range multiplier (a feat / feature that extends ranged weapon range). */
  rangeMult?: number;
}

/** Melee reach in feet from an attack's data. */
export function meleeReachFeet(a: Pick<AttackReachInput, 'rangeText' | 'reachFeet'>): number {
  if (a.reachFeet) return a.reachFeet;
  const t = (a.rangeText ?? '').toLowerCase();
  const reach = /reach\s*(\d+)\s*(?:ft|feet|')/.exec(t);
  if (reach) return Math.max(5, Number(reach[1]));
  if (/chạm|touch/.test(t) || t.includes('/')) return 5; // "20/60 ft" is a thrown weapon's throw range
  const n = /(\d+)\s*(?:ft|feet|')?/.exec(t);
  return n && Number(n[1]) >= 5 && Number(n[1]) <= 15 ? Number(n[1]) : 5;
}

/** The farthest an attack can reach, in feet; null when the data gives no range (never blocked). */
export function attackMaxFeet(a: AttackReachInput): number | null {
  if (a.attackRange === 'melee') return meleeReachFeet(a);
  const pair = weaponRangePair(a.rangeText);
  if (pair) return pair.long * (a.attackKind === 'spell' ? 1 : (a.rangeMult ?? 1));
  if (a.attackKind === 'spell') {
    const r = /\brange\s*(\d+)/i.exec(a.rangeText ?? '');
    const feet = r ? Number(r[1]) : parseRangeFeet(a.rangeText);
    return feet > 5 ? feet : null;
  }
  return null;
}

/**
 * Why the attack can't reach the target, or null when it can (or the data has no range / no tokens).
 * Distance is measured between the nearest squares of the two footprints.
 */
export function attackOutOfReach(
  a: AttackReachInput,
  attacker: Pick<Token, 'x' | 'y' | 'size'> | undefined,
  target: Pick<Token, 'x' | 'y' | 'size'> | undefined,
): string | null {
  if (!attacker || !target) return null;
  const max = attackMaxFeet(a);
  if (max === null) return null;
  const feet = edgeFeet(attacker, tokenSpan(attacker), target, tokenSpan(target));
  if (feet <= max) return null;
  return a.attackRange === 'melee'
    ? `Mục tiêu cách ${feet} ft — ngoài tầm với cận chiến (${max} ft)`
    : `Mục tiêu cách ${feet} ft — ngoài tầm tối đa (${max} ft)`;
}
