import { classLevelOf } from './rules.js';
import type { CharacterSheet, DamageRider } from './types.js';

/**
 * Divine Smite (Paladin 2+, 2024): after a melee weapon / unarmed hit, spend a spell slot for
 * 2d8 radiant +1d8 per slot level above 1st (+1d8 vs fiend / undead, the player adds it). Paladin's
 * Smite gives one free cast per long rest. On the sheet it is armed before the damage roll: arming
 * spends the slot (or the free use), switching it off before the swing gives it back, and the damage
 * roll switches it off like any one-shot rider.
 */

export const SMITE_RIDER_ID = 'divine-smite';
/** `subclassUses` key of the free cast (a long rest clears every pool). */
export const SMITE_FREE_KEY = 'paladin-smite-free';

export const hasDivineSmite = (sheet: CharacterSheet): boolean => classLevelOf(sheet, 'paladin') >= 2;

export const smiteDice = (slotLevel: number): string => `${1 + Math.max(1, slotLevel)}d8`;

export function smiteFreeLeft(sheet: CharacterSheet): boolean {
  return !sheet.subclassUses?.[SMITE_FREE_KEY];
}

/** The armed smite rider, if any. */
export function armedSmite(sheet: CharacterSheet): DamageRider | undefined {
  return (sheet.damageRiders ?? []).find((r) => r.id === SMITE_RIDER_ID && r.enabled);
}

/** Slot levels with a slot left. */
export function smiteSlotLevels(sheet: CharacterSheet): number[] {
  return (sheet.spellSlots ?? []).filter((s) => s.level >= 1 && s.used < s.max).map((s) => s.level);
}

/** Arm with a slot of `slotLevel`, or `free` (Paladin's Smite). Undefined = nothing to spend. */
export function armSmite(sheet: CharacterSheet, use: number | 'free'): CharacterSheet | undefined {
  const base = disarmSmite(sheet);
  let slotLevel: number;
  let next: CharacterSheet;
  if (use === 'free') {
    if (!smiteFreeLeft(base)) return undefined;
    slotLevel = 1; // cast at its lowest level
    next = { ...base, subclassUses: { ...(base.subclassUses ?? {}), [SMITE_FREE_KEY]: 1 } };
  } else {
    const slot = (base.spellSlots ?? []).find((s) => s.level === use);
    if (!slot || slot.used >= slot.max) return undefined;
    slotLevel = use;
    next = { ...base, spellSlots: base.spellSlots.map((s) => (s === slot ? { ...s, used: s.used + 1 } : s)) };
  }
  const rider: DamageRider = {
    id: SMITE_RIDER_ID,
    name: use === 'free' ? 'Divine Smite (miễn phí)' : `Divine Smite (ô ${slotLevel})`,
    dice: smiteDice(slotLevel),
    type: 'radiant',
    scope: 'melee',
    once: true,
    enabled: true,
    spent: use === 'free' ? 0 : slotLevel,
  };
  return { ...next, damageRiders: [...(next.damageRiders ?? []).filter((r) => r.id !== SMITE_RIDER_ID), rider] };
}

/** Switch an armed smite off before the swing: the slot / free use comes back. */
export function disarmSmite(sheet: CharacterSheet): CharacterSheet {
  const r = armedSmite(sheet);
  const riders = (sheet.damageRiders ?? []).filter((x) => x.id !== SMITE_RIDER_ID);
  if (!r) return riders.length === (sheet.damageRiders ?? []).length ? sheet : { ...sheet, damageRiders: riders };
  let next: CharacterSheet = { ...sheet, damageRiders: riders };
  if (r.spent === 0) {
    const { [SMITE_FREE_KEY]: _f, ...rest } = sheet.subclassUses ?? {};
    next = { ...next, subclassUses: rest };
  } else if (r.spent) {
    next = { ...next, spellSlots: sheet.spellSlots.map((s) => (s.level === r.spent ? { ...s, used: Math.max(0, s.used - 1) } : s)) };
  }
  return next;
}

/** Spells cast right after a weapon hit (Divine Smite, Searing Smite, homebrew smites…): their damage
 *  shares that hit's crit, like Sneak Attack. Recognised by name. */
export function isAfterHitSpell(name: string): boolean {
  return /\bsmite\b/i.test(name);
}
