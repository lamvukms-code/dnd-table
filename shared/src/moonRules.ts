import type { Ability, ActiveEffect, CharacterSheet, ConditionType, DamagePart, SceneLight, SheetAction, Statblock, Token } from './types.js';
import type { MonsterMechanic } from './monsterMechanics.js';
import { crToNumber } from './rules.js';

/**
 * Rules of the moon in the sky, as data (a campaign's moons live in a git-ignored local file).
 * While a moon is up the engine applies them in four ways:
 *  - `effects`: ActiveEffects put on each matching token when the moon rises (and on tokens added
 *    while it is up), tagged `moon` so they go when it sets — visible and removable on the token;
 *  - `mechanics`: monster mechanics added to matching monsters (extra damage on a hit, advantage…);
 *  - `actions`: extra actions on matching monsters' cards (save / area buttons like any monster action);
 *  - global rules (`damageBonus`, `speedHalfInDark`, `checkModes`) and DM `reminders`.
 * Amounts may be `cr` (the monster's CR, at least 1), `pb`, `trait` (the trait table's damage by CR);
 * DCs may be `trait` or `trait+str` (the trait table's DC by CR, plus an ability modifier).
 */

export interface MoonWho {
  /** Monsters only (a token with a stat block and no character sheet) / characters only. */
  monster?: boolean;
  pc?: boolean;
  /** Creature types (found in the stat block's `meta` line, e.g. "beast"); characters count as `pcType`. */
  types?: string[];
  notTypes?: string[];
  maxCr?: number;
  /** Only creatures that can see the moon: INT at least `minInt`, or level / CR above `aboveLevelOrCr`. */
  sees?: { minInt?: number; aboveLevelOrCr?: number };
  /** Only creatures with at least this swimming speed (read from the stat block's speed line). */
  swimMin?: number;
}

type Amount = number | string; // a number, a dice string, or 'cr' / 'pb' / 'trait'

export interface MoonEffectRule {
  who: MoonWho;
  name: string;
  note?: string;
  resist?: string[];
  /** Resistant already (stat block or sheet)? Then immune instead. */
  upgradeToImmune?: boolean;
  immune?: string[];
  /** Temp HP when the moon rises (and when added while it is up). */
  tempHp?: Amount;
  /** Melee attackers take this while the bearer still has temp HP. */
  retaliate?: { amount: Amount; type: string };
  condition?: ConditionType;
  /** With `condition: 'blinded'`: still perceives within this range (no blinded penalties there). */
  blindsightFt?: number;
  deathSaveDisadvantage?: boolean;
  speedHalf?: boolean;
  /** The first time it takes one of these damage types it bursts (saves around it, itself included). */
  burstOnDamage?: { types: string[]; radiusFt: number; ability: Ability; dc: Amount; damage: Amount; damageType: string; selfDisadvantage?: boolean };
  /** A die off its attacks / saves (bane), only while it stands in this light (e.g. 'moon'). */
  rollPenaltyInLight?: { dice: string; light?: SceneLight; scopes: ('attack' | 'save')[] };
  /** Advantage on saves against these conditions. */
  saveAdvantageVs?: ConditionType[];
}

export interface MoonMechanicRule {
  who: MoonWho;
  name: string;
  hitExtra?: { amount: Amount; type: string; meleeOnly?: boolean };
  attackAdvantageVs?: ConditionType;
}

export interface MoonActionRule {
  who: MoonWho;
  name: string;
  actionType: SheetAction['actionType'];
  description: string;
  save?: { ability: Ability; dc: Amount };
  damage?: { amount: Amount; type: string }[];
}

export interface MoonReminder {
  text: string;
  /** Rolled with the other hourly travel checks by the moon card's "every hour" button. */
  hourly?: boolean;
  /** A button that makes the matching creatures on the map save against madness (the DM gives the DC). */
  madness?: { tier: 'short' | 'long' | 'indefinite'; who: MoonWho; label?: string };
  /** A quick roll for the DM (e.g. "1d6" for the hourly travel check). */
  roll?: string;
  label?: string;
}

export interface MoonRuleSet {
  effects?: MoonEffectRule[];
  mechanics?: MoonMechanicRule[];
  actions?: MoonActionRule[];
  /** Every damage roll that has this type gets + amount of it (the attacker's PB…). */
  damageBonus?: { type: string; amount: Amount }[];
  /** Speed is halved for creatures standing in dim light or darkness. */
  speedHalfInDark?: boolean;
  /** Ability checks with these skills roll with this mode. */
  checkModes?: { who: MoonWho; skill: string; mode: 'advantage' | 'disadvantage' }[];
  /** A flat bonus / penalty on checks with this skill (e.g. −10 Perception in a blizzard). */
  checkBonus?: { who: MoonWho; skill: string; amount: number }[];
  /** Sight: darkvision doesn't work, dim light counts as darkness, or every light level is one step brighter. */
  vision?: { noDarkvision?: boolean; dimIsDark?: boolean; brighten?: boolean };
  /** Initiative at disadvantage for creatures in dim light / darkness. */
  initiativeDisadvantageInDark?: boolean;
  /** Saves against madness: modes by creature / light, another ability, an automatic success for a
   *  damage resistance, a bonus on the madness table roll, or a different outcome on a failure. */
  madness?: {
    saves?: { who: MoonWho; mode: 'advantage' | 'disadvantage'; unlessLight?: SceneLight }[];
    ability?: Ability;
    autoPassIfResists?: string;
    tableBonus?: number;
    outcome?: 'exhaustion';
    /** When the moon rises: matching characters save (WIS) or gain this madness; failing by 5+ gives `failBy5Tier`. */
    onRise?: { who: MoonWho; tier: MadnessTierKey; failBy5Tier?: MadnessTierKey };
    /** A character taking fire (or another type) damage ≥ its level in one turn saves (WIS) or gains this madness. */
    onTurnDamage?: { type: string; tier: MadnessTierKey };
    /** A character failing a save with this ability (not a madness save) gains this madness, no save. */
    onFailedSave?: { ability: Ability; tier: MadnessTierKey };
    /** A character gaining any madness also saves (CON) or gains exhaustion; resisting `autoPassIfResists` passes. */
    onGain?: { ability: Ability; autoPassIfResists?: string; exhaustion: number };
    /** Said in the log when a character passes a save against madness (an ink cloud…). */
    onPassText?: string;
    /** A failed ability check (the DM marks it on the roll) → save (WIS) against this madness. */
    onFailedCheck?: { tier: MadnessTierKey };
    /** What a madness gained under this moon does, by tier (`all` = every tier), for as long as it lasts. */
    effects?: Partial<Record<MadnessTierKey | 'all', MadnessEffectTemplate[]>>;
  };
  /** Long rest under this moon: a save or no benefits; `askShelter` = only without a roof. */
  longRestSave?: { ability: Ability; dc: number; askShelter?: boolean };
  /** Spells can't give these conditions to matching creatures (a slippery body: no magical restraints). */
  spellConditionImmunity?: { who: MoonWho; conditions: ConditionType[] }[];
  reminders?: MoonReminder[];
}

export type MadnessTierKey = 'short' | 'long' | 'indefinite';

/** One effect a moon's madness puts on the character (as an ActiveEffect tied to the madness). */
export interface MadnessEffectTemplate {
  name: string;
  note?: string;
  conditions?: ConditionType[];
  /** A die off attacks / saves (−1d4…). */
  rollPenalty?: { dice: string; scopes: ('attack' | 'save')[] };
  /** Damage at the start of each of its turns. */
  turnDamage?: { dice: string; type: string };
  /** Extra damage on its weapon hits (`melee` only). */
  attackRiders?: { dice: string; type: string; label: string; melee?: boolean }[];
  speedHalf?: boolean;
  /** Speed 0 (until `rounds` runs out). */
  speedZero?: boolean;
  acBonus?: number;
  saveMod?: { abilities: Ability[]; amount: number };
  saveDisadvantage?: Ability[];
  saveAdvantage?: Ability[];
  rollDisadvantage?: ('attack' | 'check' | 'save')[];
  noReactions?: boolean;
  checkDisadvantage?: string[];
  /** Lasts only this many rounds (in combat), not the whole madness. */
  rounds?: number;
  /** Damage once, when the madness is gained. */
  damageOnGain?: { dice: string; type: string };
}

export interface MoonRulesFile {
  /** Madness DC by average party level: the first row whose `maxLevel` covers it. */
  madnessDcTable?: { maxLevel: number; dc: number }[];
  /** Trait DC / damage by CR: the first row whose `maxCr` covers the CR. */
  traitTable?: { maxCr: number; dc: number; dice: string }[];
  /** Creature type characters count as for `types` (default "humanoid"). */
  pcType?: string;
  moons?: Record<string, MoonRuleSet>;
}

let RULES: MoonRulesFile = {};
export function registerMoonRules(f: MoonRulesFile | undefined): void {
  RULES = f && typeof f === 'object' ? f : {};
}
export function moonRules(key: string | undefined | null): MoonRuleSet | undefined {
  return key ? RULES.moons?.[key] : undefined;
}

/** What the rules need to know about a token. */
export interface MoonSubject {
  statblock?: (Pick<Statblock, 'proficiencyBonus' | 'abilities'> & { meta?: string; cr?: string; speedNote?: string }) | null;
  sheet?: Pick<CharacterSheet, 'level' | 'abilities' | 'proficiencyBonus'> | null;
}

const crOf = (s: MoonSubject): number => (s.statblock ? crToNumber(String(s.statblock.cr ?? '0')) : 0);

export function traitOf(cr: number): { dc: number; dice: string } {
  const row = (RULES.traitTable ?? []).find((r) => cr <= r.maxCr);
  return row ? { dc: row.dc, dice: row.dice } : { dc: 10, dice: '1d4' };
}

export function moonWhoMatches(who: MoonWho, s: MoonSubject): boolean {
  const isMonster = !!s.statblock && !s.sheet;
  if (who.monster && !isMonster) return false;
  if (who.pc && !s.sheet) return false;
  if (!s.statblock && !s.sheet) return false;
  const type = (s.sheet ? (RULES.pcType ?? 'humanoid') : (s.statblock?.meta ?? '')).toLowerCase(); // "Large beast, unaligned"
  if (who.types?.length && !who.types.some((t) => type.includes(t.toLowerCase()))) return false;
  if (who.notTypes?.some((t) => type.includes(t.toLowerCase()))) return false;
  if (who.maxCr != null && (!isMonster || crOf(s) > who.maxCr)) return false;
  if (who.swimMin != null) {
    const swim = Number(/swim(?:ming)?\s*(\d+)/i.exec(s.statblock?.speedNote ?? '')?.[1] ?? 0);
    if (!s.statblock || s.sheet || swim < who.swimMin) return false;
  }
  if (who.sees) {
    const int = (s.sheet ?? s.statblock)?.abilities?.int ?? 10;
    const lvl = s.sheet ? s.sheet.level : crOf(s);
    const okInt = who.sees.minInt != null && int >= who.sees.minInt;
    const okLvl = who.sees.aboveLevelOrCr != null && lvl > who.sees.aboveLevelOrCr;
    if (!okInt && !okLvl) return false;
  }
  return true;
}

/** A rule amount for this creature: 'cr' (at least 1), 'pb', 'trait' (dice), a number or dice. */
export function moonAmount(a: Amount, s: MoonSubject): string {
  if (typeof a === 'number') return String(a);
  if (a === 'cr') return String(Math.max(1, Math.floor(crOf(s))));
  if (a === 'pb') return String(s.sheet?.proficiencyBonus ?? s.statblock?.proficiencyBonus ?? 2);
  if (a === 'trait') return traitOf(crOf(s)).dice;
  return a;
}

export function moonDc(dc: Amount, s: MoonSubject): number {
  if (typeof dc === 'number') return dc;
  const m = /^trait(?:\+(str|dex|con|int|wis|cha))?$/.exec(dc);
  if (!m) return Number(dc) || 10;
  const base = traitOf(crOf(s)).dc;
  if (!m[1]) return base;
  const score = (s.sheet ?? s.statblock)?.abilities?.[m[1] as Ability] ?? 10;
  return base + Math.floor((score - 10) / 2);
}

/** The ActiveEffects (and temp HP) the rising moon gives this creature. `resistant` = types it already resists. */
export function moonEffectsFor(
  moonKey: string,
  s: MoonSubject,
  resistant: string[] = [],
  newId: () => string,
): { effects: ActiveEffect[]; tempHp: number } {
  const set = moonRules(moonKey);
  const out: ActiveEffect[] = [];
  let tempHp = 0;
  for (const r of set?.effects ?? []) {
    if (!moonWhoMatches(r.who, s)) continue;
    const e: ActiveEffect = { id: newId(), name: `🌕 ${r.name}`, moon: moonKey, note: r.note };
    const res = (r.resist ?? []).map((x) => x.toLowerCase());
    const up = r.upgradeToImmune ? res.filter((x) => resistant.includes(x)) : [];
    if (res.length - up.length) e.resist = res.filter((x) => !up.includes(x));
    if (up.length || r.immune?.length) e.immune = [...up, ...(r.immune ?? []).map((x) => x.toLowerCase())];
    if (r.retaliate) e.retaliate = { dice: moonAmount(r.retaliate.amount, s), type: r.retaliate.type };
    if (r.condition) e.condition = r.condition;
    if (r.blindsightFt) e.blindsightFt = r.blindsightFt;
    if (r.deathSaveDisadvantage) e.deathSaveDisadvantage = true;
    if (r.speedHalf) e.speedHalf = true;
    if (r.rollPenaltyInLight) e.rollPenalty = { dice: r.rollPenaltyInLight.dice, scopes: r.rollPenaltyInLight.scopes, light: r.rollPenaltyInLight.light };
    if (r.saveAdvantageVs?.length) e.saveAdvantageVs = r.saveAdvantageVs;
    if (r.burstOnDamage) {
      const b = r.burstOnDamage;
      e.burstOnDamage = {
        types: b.types.map((x) => x.toLowerCase()),
        radiusFt: b.radiusFt,
        save: { ability: b.ability, dc: moonDc(b.dc, s) },
        damage: { dice: moonAmount(b.damage, s), type: b.damageType },
        selfDisadvantage: b.selfDisadvantage,
      };
    }
    if (r.tempHp != null) {
      const n = Number(moonAmount(r.tempHp, s));
      if (Number.isFinite(n)) tempHp = Math.max(tempHp, n);
    }
    out.push(e);
  }
  return { effects: out, tempHp };
}

/** Monster mechanics the moon adds to this monster. */
export function moonMechanicsFor(moonKey: string | undefined | null, s: MoonSubject): MonsterMechanic[] {
  const out: MonsterMechanic[] = [];
  for (const r of moonRules(moonKey)?.mechanics ?? []) {
    if (!moonWhoMatches(r.who, s)) continue;
    const from = `🌕 ${r.name}`;
    if (r.hitExtra) out.push({ kind: 'hitExtraDamage', dice: moonAmount(r.hitExtra.amount, s), type: r.hitExtra.type, meleeOnly: r.hitExtra.meleeOnly, from });
    if (r.attackAdvantageVs) out.push({ kind: 'attackAdvantage', when: [`targetCondition:${r.attackAdvantageVs}`], from });
  }
  return out;
}

/** Extra actions the moon gives this monster (shown on its card like its own actions). */
export function moonActionsFor(moonKey: string | undefined | null, s: MoonSubject): SheetAction[] {
  return (moonRules(moonKey)?.actions ?? [])
    .filter((r) => moonWhoMatches(r.who, s))
    .map((r, i) => {
      const dmg: DamagePart[] = (r.damage ?? []).map((d) => ({ dice: moonAmount(d.amount, s), type: d.type }));
      const dc = r.save ? moonDc(r.save.dc, s) : undefined;
      return {
        id: `moon:${moonKey}:${i}`,
        name: `🌕 ${r.name}`,
        actionType: r.actionType,
        description: r.description.replace(/\{dc\}/g, String(dc ?? '')).replace(/\{damage\}/g, dmg.map((d) => `${d.dice} ${d.type}`).join(' + ')),
        // a pure save action: its damage is the action's own (rolled on a failed save)
        ...(r.save && dc != null ? { save: { ability: r.save.ability, dc } } : {}),
        ...(dmg.length ? { damage: dmg[0].dice, damageType: dmg[0].type, extraDamage: dmg.slice(1) } : {}),
      } as SheetAction;
    });
}

/** Extra damage parts from the moon for a damage roll with these parts (e.g. thunder + the attacker PB). */
export function moonDamageBonus(moonKey: string | undefined | null, parts: { type?: string }[], attacker: MoonSubject): DamagePart[] {
  const types = new Set(parts.map((p) => (p.type ?? '').toLowerCase()));
  return (moonRules(moonKey)?.damageBonus ?? [])
    .filter((b) => types.has(b.type.toLowerCase()))
    .map((b) => ({ dice: moonAmount(b.amount, attacker), type: b.type, label: '🌕 trăng' }));
}

/** Speed after the moon: halved by a `speedHalf` effect, or in dim light / darkness under a `speedHalfInDark` moon. */
export function moonSpeed(speed: number, moonKey: string | undefined | null, effects: ActiveEffect[] | undefined, light: SceneLight | undefined): number {
  const dark = !!moonRules(moonKey)?.speedHalfInDark && (light === 'dim' || light === 'dark');
  return (effects ?? []).some((e) => e.speedHalf) || dark ? Math.floor(speed / 10) * 5 : speed;
}

/** Roll mode the moon gives an ability check with this skill (e.g. Stealth advantage), with the reason. */
export function moonCheckMode(moonKey: string | undefined | null, skill: string, s: MoonSubject): { mode: 'advantage' | 'disadvantage'; why: string } | null {
  const r = (moonRules(moonKey)?.checkModes ?? []).find((c) => c.skill.toLowerCase() === skill.toLowerCase() && moonWhoMatches(c.who, s));
  return r ? { mode: r.mode, why: `🌕 trăng: ${r.mode === 'advantage' ? 'lợi thế' : 'bất lợi'} ${skill}` } : null;
}

/** Remove the moon's effects from a token's list. */
export const withoutMoonEffects = (effects: ActiveEffect[] | undefined): ActiveEffect[] => (effects ?? []).filter((e) => !e.moon);

/** A blinded creature with blindsight: within range it isn't treated as blinded. */
export function blindsightCovers(t: Pick<Token, 'effects'> | undefined, distanceFt: number | undefined): boolean {
  if (distanceFt == null) return false;
  return (t?.effects ?? []).some((e) => e.blindsightFt != null && distanceFt <= e.blindsightFt);
}

const LIGHT_STEPS: SceneLight[] = ['dark', 'dim', 'bright'];
/** The light level under this moon: dim counts as darkness, or every level one step brighter. */
export function moonLight(moonKey: string | undefined | null, light: SceneLight | undefined): SceneLight | undefined {
  const v = moonRules(moonKey)?.vision;
  if (!v || !light) return light;
  if (v.dimIsDark && light === 'dim') return 'dark';
  if (v.brighten) {
    const i = LIGHT_STEPS.indexOf(light);
    if (i >= 0 && i < LIGHT_STEPS.length - 1) return LIGHT_STEPS[i + 1];
    if (light === 'moon') return 'bright';
  }
  return light;
}

/** Darkvision under this moon (0 when the moon makes it useless). */
export function moonDarkvision(moonKey: string | undefined | null, ft: number): number {
  return moonRules(moonKey)?.vision?.noDarkvision ? 0 : ft;
}

/** Dice taken off this attack / save by the bearer's effects (bane while standing in moonlight). */
export function moonRollPenalty(effects: ActiveEffect[] | undefined, light: SceneLight | undefined, scope: 'attack' | 'save'): { dice: string; why: string } | null {
  const e = (effects ?? []).find((x) => x.rollPenalty?.scopes.includes(scope) && (!x.rollPenalty.light || x.rollPenalty.light === light));
  return e ? { dice: e.rollPenalty!.dice, why: `${e.name.replace(/^🌕\s*/, '🌕 ')}: −${e.rollPenalty!.dice}` } : null;
}

/** Initiative at disadvantage here (the moon makes dim light / darkness sticky). */
export function moonInitiativeDisadvantage(moonKey: string | undefined | null, light: SceneLight | undefined): boolean {
  return !!moonRules(moonKey)?.initiativeDisadvantageInDark && (light === 'dim' || light === 'dark');
}

/** Flat bonus the moon gives a check with this skill. */
export function moonCheckBonus(moonKey: string | undefined | null, skill: string, s: MoonSubject): { amount: number; why: string } | null {
  const r = (moonRules(moonKey)?.checkBonus ?? []).filter((c) => c.skill.toLowerCase() === skill.toLowerCase() && moonWhoMatches(c.who, s));
  if (!r.length) return null;
  const amount = r.reduce((a, c) => a + c.amount, 0);
  return { amount, why: `🌕 trăng: ${amount >= 0 ? '+' : ''}${amount} ${skill}` };
}

/** How the moon changes a save against madness for this creature. */
export function moonMadnessSave(
  moonKey: string | undefined | null,
  s: MoonSubject,
  light: SceneLight | undefined,
  resists: string[] = [],
): { ability?: Ability; mode: 'advantage' | 'disadvantage' | 'normal'; autoPass?: string; why: string[]; tableBonus: number; outcome?: 'exhaustion' } {
  const m = moonRules(moonKey)?.madness;
  if (!m) return { mode: 'normal', why: [], tableBonus: 0 };
  let adv = false;
  let dis = false;
  const why: string[] = [];
  for (const r of m.saves ?? []) {
    if (!moonWhoMatches(r.who, s) || (r.unlessLight && light === r.unlessLight)) continue;
    if (r.mode === 'advantage') adv = true;
    else dis = true;
    why.push(`trăng: ${r.mode === 'advantage' ? 'lợi thế' : 'bất lợi'}`);
  }
  const autoPass = m.autoPassIfResists && resists.map((x) => x.toLowerCase()).includes(m.autoPassIfResists.toLowerCase()) ? `kháng ${m.autoPassIfResists}` : undefined;
  return { ability: m.ability, mode: adv && !dis ? 'advantage' : dis && !adv ? 'disadvantage' : 'normal', autoPass, why, tableBonus: m.tableBonus ?? 0, outcome: m.outcome };
}

/** A spell can't give this condition to this creature under the moon. */
export function moonSpellConditionImmune(moonKey: string | undefined | null, s: MoonSubject, condition: ConditionType | undefined): boolean {
  if (!condition) return false;
  return (moonRules(moonKey)?.spellConditionImmunity ?? []).some((r) => r.conditions.includes(condition) && moonWhoMatches(r.who, s));
}

/** The moon's Madness DC for a party of this average level (13 when the table is missing). */
export function madnessDcFor(avgLevel: number): number {
  const row = (RULES.madnessDcTable ?? []).find((r) => avgLevel <= r.maxLevel);
  return row?.dc ?? 13;
}

/** Average level of the player characters (sheets that are characters, not NPCs / companions). */
export function partyMadnessDc(sheets: Pick<CharacterSheet, 'level' | 'kind' | 'hiddenFromPlayers'>[]): number {
  const pcs = sheets.filter((s) => (s.kind ?? 'pc') === 'pc' && !s.hiddenFromPlayers);
  if (!pcs.length) return madnessDcFor(1);
  return madnessDcFor(Math.round(pcs.reduce((a, s) => a + (s.level || 1), 0) / pcs.length));
}

/** The effects a madness of this tier gained under this moon puts on the character (tied to `madnessId`). */
export function moonMadnessEffects(
  moonKey: string | undefined | null,
  tier: MadnessTierKey,
  madnessId: string,
  newId: () => string,
  round?: number,
): { effects: ActiveEffect[]; damage: { dice: string; type: string; why: string }[] } {
  const set = moonRules(moonKey)?.madness?.effects;
  const list = [...(set?.all ?? []), ...(set?.[tier] ?? [])];
  const effects: ActiveEffect[] = [];
  const damage: { dice: string; type: string; why: string }[] = [];
  for (const t of list) {
    const base: ActiveEffect = { id: newId(), name: `🌀 ${t.name}`, note: t.note, madnessId };
    if (t.rounds && round != null) base.expiresRound = round + t.rounds;
    if (t.rollPenalty) base.rollPenalty = { dice: t.rollPenalty.dice, scopes: t.rollPenalty.scopes };
    if (t.turnDamage) base.turnDamage = t.turnDamage;
    if (t.attackRiders) base.attackRiders = t.attackRiders;
    if (t.speedHalf) base.speedHalf = true;
    if (t.speedZero) base.speedPenalty = 999;
    if (t.acBonus) base.acBonus = t.acBonus;
    if (t.saveMod) base.saveMod = t.saveMod;
    if (t.saveDisadvantage) base.saveDisadvantage = t.saveDisadvantage;
    if (t.saveAdvantage) base.saveAdvantage = t.saveAdvantage;
    if (t.rollDisadvantage) base.rollDisadvantage = t.rollDisadvantage;
    if (t.noReactions) base.noReactions = true;
    if (t.checkDisadvantage) base.checkDisadvantage = t.checkDisadvantage.map((x) => x.toLowerCase());
    const conds = t.conditions ?? [];
    // one effect per condition (an effect carries one condition); the first keeps the other fields
    if (!conds.length) effects.push(base);
    conds.forEach((c, i) => effects.push(i === 0 ? { ...base, condition: c } : { id: newId(), name: base.name, note: base.note, madnessId, condition: c, expiresRound: base.expiresRound }));
    if (t.damageOnGain) damage.push({ ...t.damageOnGain, why: t.name });
  }
  return { effects, damage };
}

/** Save modifiers from the bearer's effects for one ability: a flat amount and disadvantage. */
export function effectSaveMods(effects: ActiveEffect[] | undefined, ability: Ability): { amount: number; disadvantage: boolean } {
  let amount = 0;
  let disadvantage = false;
  for (const e of effects ?? []) {
    if (e.saveMod?.abilities.includes(ability)) amount += e.saveMod.amount;
    if (e.saveDisadvantage?.includes(ability)) disadvantage = true;
  }
  return { amount, disadvantage };
}

/** Ability-score points the bearer's effects add to / take from one ability: the biggest gain plus
 *  the biggest loss (two gains from one source don't stack). */
export function effectAbilityScoreChange(effects: ActiveEffect[] | undefined, ability: Ability): number {
  let gain = 0;
  let loss = 0;
  for (const e of effects ?? []) {
    const m = e.abilityScoreMod;
    if (!m || m.ability !== ability) continue;
    if (m.amount > gain) gain = m.amount;
    if (m.amount < loss) loss = m.amount;
  }
  return gain + loss;
}

const ABILITY_KEYS: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/**
 * Bring a sheet's (or token stat block's) scores in step with the score changes its effects carry:
 * the base score is `abilities − abilityFx`; the effective score (base + change, kept 1..30) is
 * written into `abilities`, so every rule that reads a score — attacks, damage, AC, DCs, saves,
 * checks, initiative — uses it with no extra code. Returns true when anything changed.
 */
export function syncAbilityFx(
  holder: { abilities: Record<Ability, number>; abilityFx?: Partial<Record<Ability, number>> },
  effects: ActiveEffect[] | undefined,
): boolean {
  // a bare stat block (name only) has no scores to change
  if (!holder.abilities) return false;
  let changed = false;
  const fx: Partial<Record<Ability, number>> = { ...(holder.abilityFx ?? {}) };
  for (const a of ABILITY_KEYS) {
    const applied = fx[a] ?? 0;
    const base = (holder.abilities[a] ?? 10) - applied;
    const want = effectAbilityScoreChange(effects, a);
    const next = want ? Math.max(1, Math.min(30, base + want)) : base;
    const nowApplied = next - base;
    if (nowApplied === applied) continue;
    changed = true;
    holder.abilities = { ...holder.abilities, [a]: next };
    if (nowApplied) fx[a] = nowApplied;
    else delete fx[a];
  }
  if (changed) holder.abilityFx = Object.keys(fx).length ? fx : undefined;
  return changed;
}
