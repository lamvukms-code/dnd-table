import type { Token } from './types.js';

/**
 * House rule "brutal strike": a single hit that takes more than half of a small monster's max HP forces
 * it to roll a death save — a flat d20 against DC 10 or half the damage just taken, whichever is
 * higher. On a fail it dies on the spot. Bosses and the players' side are immune.
 */

/** A boss: the DM's own call when set (`token.boss`), else any legendary creature or outer god (God's Bane tag). */
export function isBossToken(t: Token): boolean {
  if (typeof t.boss === 'boolean') return t.boss;
  return (t.statblock?.legendaryActionsPerRound ?? 0) > 0 || t.baneTag === 'greatOne';
}

/** Whether this creature can be felled by a brutal strike: a monster (stat block, own HP, not linked
 *  to a character sheet, not handed to a player) that is not a boss. */
export function brutalStrikeEligible(t: Token, linkedToSheet: boolean): boolean {
  if (linkedToSheet || t.controllerId || t.side === 'party' || t.godsBaneBlade) return false;
  if (!t.statblock || typeof t.maxHp !== 'number' || t.maxHp <= 0) return false;
  return !isBossToken(t);
}

/** The hit took strictly more than half its max HP, and it is still standing. */
export function brutalStrikeTriggers(hpLost: number, maxHp: number, hpAfter: number): boolean {
  return maxHp > 0 && hpAfter > 0 && hpLost * 2 > maxHp;
}

export const brutalStrikeDc = (damage: number): number => Math.max(10, Math.floor(damage / 2));
