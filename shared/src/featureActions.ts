import type { Ability, ActiveEffect, CharacterSheet, ConditionType } from './types.js';
import { abilityMod, classLevelOf, spellAttackBonus, spellSaveDc, totalLevelOf } from './rules.js';
import { rollNotation } from './dice.js';

/**
 * "Feature action": a button a class/subclass/species feature (or an item) declares in the DM's
 * local data, run through the app's existing flows (attack roll, saving throw, area, effect,
 * temp HP, heal). The mechanics are generic; the feature text stays in the git-ignored data.
 *
 * Formulas (dice / amounts) may use: `pb`, `lvl` (level in the feature's class), `mod:str` … `mod:cha`,
 * `N*term` ("2*lvl", "2*mod:con"), `term/N` (rounded down: "mod:wis/2", "lvl/3") and dice counts
 * from a term ("mod:cond8"). Example: "1d6+mod:str", "2*mod:con", "1d8+mod:wis".
 */
export interface FeatureAction {
  label: string;
  /** This option's own rules, for the sheet's hover pop-up (else it is cut from the feature's description). */
  desc?: string;
  /** surge: one more Action this turn (Action Surge). poolHeal: heal an amount the player picks, paid from the use pool (Lay On Hands). */
  kind: 'attack' | 'damage' | 'save' | 'aoe' | 'effect' | 'tempHp' | 'heal' | 'summon' | 'form' | 'surge' | 'poolHeal' | 'drain' | 'stealTempHp' | 'zone';
  /** zone: a lingering area placed with the `area` template (a wall, a sphere of darkness…). Damage = `dice`
   *  (of `type`) on entering / ending a turn inside; `save` (or none = always), `rounds` = how long
   *  (default: until the start of the character's next turn). heal + `area`: one roll heals every ally inside. */
  zone?: { label?: string; noSave?: boolean; ignoreResist?: boolean; spare?: 'source' | 'allies'; blindInside?: boolean; rounds?: number };
  /** form: the form this button puts the character in (`sheet.activeForm`); passives with `whileForm` follow it. */
  form?: string;
  /** On a `pick` feature: this option can be learned only from this class level on. */
  pickLevel?: number;
  /** Action economy spent (default: none). */
  cost?: 'action' | 'bonus' | 'reaction';
  /** The button also takes the Dash action, paid with its `cost` (Action / Bonus Action): the
   *  character's token gets its Speed again as movement this turn. */
  dash?: boolean;
  /** Usable only while the character's own token carries an effect of one of these names (a dance,
   *  a stance). Like the other `while…` conditions, the button is greyed out until it holds. */
  whileEffect?: string[];
  /** Usable only while the character is raging. */
  whileRaging?: boolean;
  /** Usable only while a feature counter is at least `min` (`label` names it in the reason). */
  whileCounter?: { id: string; min: number; label?: string };
  /** Usable only in this form (`sheet.activeForm`; '*' = any form). */
  whileForm?: string;
  /** Usable only while the character is at 0 HP and not dead ("when you drop to 0 HP…"). */
  atZeroHp?: boolean;
  /** Also roll this skill check when used (a song sung with a Performance check): the result is in the
   *  log for the player to read against the button's text. Conditions on the character (Frightened,
   *  Poisoned) give disadvantage as on the Skills tab. */
  check?: string;
  /** Spend one use of the feature's own `uses` pool (default true when the feature has one). */
  spendsUse?: boolean;
  /** 'self' = the character's own token; default the sheet's current target. */
  target?: 'self' | 'target';
  /** attack: 'spell' | an ability ('str', 'dex') + PB | 'finesse' (best of STR/DEX) + PB | a number. */
  attack?: 'spell' | 'finesse' | Ability | number;
  /** damage / heal / temp HP formula. */
  dice?: string;
  /** `dice` by class level ({ 3: '2*mod:con', 14: '3*mod:con' }) — wins over `dice`. */
  diceByLevel?: Record<number, string>;
  /** attack: a weapon-style strike — Rage, feature riders and armed riders apply as on a weapon row. */
  weapon?: boolean;
  /** Pact eyes: 'reload' fills every eye; 'fire' = one eye fires all its shots (one beam each, `dice` per beam
   *  ignored: 1d12 necrotic, + CHA with Agonizing Blast); 'reaction' = a single shot. */
  eyes?: 'reload' | 'fire' | 'reaction';
  /** effect: a log line said when used, `{term}` worked out from the sheet ("+{mod:int} vào check"). */
  say?: string;
  /** Sacrifice a pact eye (spend its Pact Magic slot) to use the button. */
  spendsEye?: boolean;
  /** Arm a "great eye" (one use of the feature's pool): the next button that sacrifices an eye
   *  sacrifices none and counts the eye level (`pslot`) as the level picked here instead. `levels`:
   *  the great-eye levels by class level ({ 11: [6], 13: [6, 7] … }). */
  greatEye?: { levels: Record<number, number[]> };
  /** aoe: the character itself is never caught (an aura centred on it). */
  spareSelf?: boolean;
  /** attack: deal the damage type the character's unarmed strike has right now (a feature may change it). */
  unarmedType?: boolean;
  /** summon: a token placed next to the character (controlled by its player). */
  summon?: { label: string; ac: string; hp: string; color?: string };
  type?: string;
  /** aoe with no `save`: every creature caught (but the character and its current target) takes `dice`.
   *  save / aoe: the save the target rolls. `dc`: 'spell', 'dc:con' (8 + PB + CON), 'dc:int|con' (best), or a number. */
  save?: { ability: Ability; dc: string | number; halfOnSave?: boolean };
  /** aoe: template text ("cone 30", "15-foot cube", "cầu 10ft") and range in feet for point templates. */
  area?: string;
  rangeFeet?: number;
  /** aoe: only creatures of these types (from the stat block's type line) roll the save. */
  onlyTypes?: string[];
  range?: 'melee' | 'ranged';
  /** effect placed on the target (effect kind), or on a failed save (save / aoe). */
  effect?: FeatureEffect;
  /** A second effect placed with the first (Reckless Attack: advantage now, attackers' advantage until your turn). */
  extraEffect?: FeatureEffect;
  /** poolHeal: the pool holds dice of this size — the player spends N of them and heals Nd<die> (Boon of Recovery). */
  poolDie?: string;
  /** drain: roll `dice`, the target loses that many HP (of `type`) and the character heals the same.
   *  stealTempHp: take all the target's temporary HP; the character gains it, at most `tempHpCap`. */
  tempHpCap?: string;
  /** Ask which ability the button works on (its effect's `abilityScore` then changes that score). */
  pickAbility?: boolean;
  /** Buttons sharing this key can be used once per turn of the character, all together (in combat). */
  perTurn?: string;
  /** Buttons sharing this key normally hit each target once per combat: asks before a second time. */
  oncePerTarget?: string;
  /** HP the character loses when it uses the button (a cost paid in blood). */
  selfHpLoss?: string;
  /** Focus Points it costs (Superior Defense). */
  focusCost?: number;
  /** Also give back every Focus Point (Uncanny Metabolism). */
  refillFocus?: boolean;
  /** Regain half the Pact Magic slots, rounded up (Magical Cunning). */
  restorePact?: 'half';
  /** Trade resources: a spell slot for a Wild Shape use, or a Wild Shape use for a level 1 slot (Wild Resurgence). */
  convert?: 'slotToWildShape' | 'wildShapeToSlot';
}

/** An effect a feature button applies (formulas allowed for numbers and dice). */
export interface FeatureEffect {
  name?: string;
  condition?: ConditionType;
  note?: string;
  rounds?: number;
  repeat?: 'end-of-turn' | 'start-of-turn';
  /** AC bonus: a number or a formula ("mod:wis/2", "max1:lvl/3" = at least 1). */
  acBonus?: number | string;
  /** acBonus by class level ({ 3: '1d4', 5: '1d6' }); dice are rolled once when the effect is placed.
   *  A leading minus ('-2') takes AC away. */
  acBonusByLevel?: Record<number, string>;
  /** Ability-score points given (positive) or taken (negative) on the ability the player picked
   *  (`pickAbility`); `abilityScoreByLevel` ({ 3: '-1', 5: '-2' }) grows it with the class level. */
  abilityScore?: number | string;
  abilityScoreByLevel?: Record<number, string>;
  acMin?: number;
  /** Unarmored AC base (+ DEX), like Mage Armor's 13. */
  acBase?: number;
  resist?: string[];
  /** Extra damage on the bearer's own weapon hits while it lasts. */
  attackRiders?: { dice: string; type: string; label?: string; melee?: boolean }[];
  /** Damage dealt back to a creature that hits the bearer in melee. */
  retaliate?: { dice: string; type: string; always?: boolean };
  /** Target mark: extra damage whenever the effect's source hits the bearer (like Hunter's Mark).
   *  `diceByLevel` ({ 8: '2d6' }) grows it with the source's class level. */
  rider?: { dice: string; type: string; diceByLevel?: Record<string, string> };
  saveAdvantage?: Ability[];
  /** Ends when the bearer drops to 0 HP or is incapacitated. */
  endsWhenDown?: boolean;
  /** Ends when the bearer makes an attack roll (an invisibility that breaks on attacking). */
  consumeOnAttack?: boolean;
  /** Ends when the bearer's token moves to another square. */
  endsOnMove?: boolean;
  /** The bearer's attack rolls have advantage while it lasts. */
  rollAdvantage?: 'attack'[];
  /** Walking speed lower by this many feet (999 = speed 0). */
  speedPenalty?: number;
  /** The bearer's attacks crit on this natural roll or higher. */
  critMin?: number;
  /** Ends at the end of the bearer's current turn. */
  untilEndOfTurn?: boolean;
  /** Ends when the character who applied it starts its next turn. */
  untilYourNextTurn?: boolean;
  /** Attack rolls against the bearer have advantage while it lasts. */
  attackersAdvantage?: boolean;
  /** Attack rolls against the bearer have disadvantage while it lasts (Dodge-like). */
  attackersDisadvantage?: boolean;
  /** The bearer's movement provokes no Opportunity Attacks (Disengage-like). */
  noOpportunityAttacks?: boolean;
  /** Damage at the start of each of the bearer's turns (burning); `diceByLevel` grows with the source's class level. */
  turnDamage?: { dice: string; type: string; diceByLevel?: Record<number, string> };
  /** Weakened: the bearer's attacks add no ability modifier to their damage. */
  weakened?: boolean;
  /** The bearer can't take reactions. */
  noReactions?: boolean;
  /** Half walking speed. */
  speedHalf?: boolean;
  /** Ends at the end of the current turn of the character who applied it. */
  untilEndOfYourTurn?: boolean;
}

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

function termValue(term: string, sheet: CharacterSheet, classKey?: string): number | null {
  if (term === 'pb') return sheet.proficiencyBonus;
  // the Pact Magic slot level + 1 (a smite that adds 1 die + 1 per slot level)
  if (term === 'pslot1') return (sheet.pactSlots?.level ?? 1) + 1;
  // the Pact Magic slot level itself, and the cantrip tier (1 / 2 / 3 / 4 at character levels 1 / 5 / 11 / 17)
  if (term === 'pslot') return sheet.pactSlots?.level ?? 1;
  if (term === 'ctier') {
    const l = totalLevelOf(sheet);
    return l >= 17 ? 4 : l >= 11 ? 3 : l >= 5 ? 2 : 1;
  }
  if (term === 'lvl') return classKey ? classLevelOf(sheet, classKey) || sheet.level : sheet.level;
  const m = /^mod:(str|dex|con|int|wis|cha)$/.exec(term);
  return m ? abilityMod(sheet.abilities[m[1] as Ability]) : null;
}

/** Resolve a feature formula into plain dice notation ("1d6+mod:str" → "1d6+3", "2*lvl" → "10"). */
export function resolveFeatureFormula(expr: string, sheet: CharacterSheet, classKey?: string): string {
  let s = expr.replace(/\s+/g, '');
  // "{ctier+pslot}d12": a dice count worked out from terms
  s = s.replace(/\{([^}]+)\}/g, (_, inner: string) => String(Math.max(0, Math.floor(Number(resolveFeatureFormula(inner, sheet, classKey)) || 0))));
  s = s.replace(/(pslot1|pslot|ctier|pb|lvl|mod:[a-z]{3})\/(\d+)/g, (_, t, n) => String(Math.floor((termValue(t, sheet, classKey) ?? 0) / Number(n))));
  s = s.replace(/(\d+)\*(pslot1|pslot|ctier|pb|lvl|mod:[a-z]{3})/g, (_, n, t) => String(Number(n) * (termValue(t, sheet, classKey) ?? 0)));
  s = s.replace(/(pslot1|pslot|ctier|pb|lvl|mod:[a-z]{3})/g, (t) => String(termValue(t, sheet, classKey) ?? 0));
  // fold constant terms: "1d6+3+-1" → "1d6+2"; "4+3" → "7"
  const parts = s.match(/[+-]?[^+-]+/g) ?? [];
  let flat = 0;
  const dice: string[] = [];
  for (const p of parts) {
    if (/d/i.test(p)) dice.push(p.startsWith('+') || p.startsWith('-') ? p : `+${p}`);
    else flat += Number(p) || 0;
  }
  const out = dice.join('').replace(/^\+/, '');
  if (!out) return String(Math.max(0, flat));
  return flat ? `${out}${flat > 0 ? '+' : ''}${flat}` : out;
}

/** Save DC for a feature: 'spell', 'dc:con', 'dc:int|con' (the better), or a fixed number. */
/** Whether a stat block's type line ("Medium Beast, Unaligned") names one of `types`; no line = unknown = yes. */
export function creatureTypeMatches(meta: string | undefined, types: string[]): boolean {
  const m = (meta ?? '').toLowerCase();
  return !m || types.some((x) => new RegExp(`\\b${x.toLowerCase()}`).test(m));
}

export function resolveFeatureDc(spec: string | number, sheet: CharacterSheet): number {
  if (typeof spec === 'number') return spec;
  if (spec === 'spell') return spellSaveDc(sheet) ?? 8 + sheet.proficiencyBonus;
  const m = /^dc:([a-z|]+)$/.exec(spec);
  if (m) {
    const best = Math.max(...m[1].split('|').filter((a): a is Ability => (ABILITIES as string[]).includes(a)).map((a) => abilityMod(sheet.abilities[a])));
    return 8 + sheet.proficiencyBonus + (Number.isFinite(best) ? best : 0);
  }
  return Number(spec) || 10;
}

/** Attack bonus for a feature attack. */
export function resolveFeatureAttack(spec: FeatureAction['attack'], sheet: CharacterSheet): number {
  if (typeof spec === 'number') return spec;
  if (spec === 'spell') return spellAttackBonus(sheet) ?? sheet.proficiencyBonus;
  if (spec === 'finesse') return Math.max(abilityMod(sheet.abilities.str), abilityMod(sheet.abilities.dex)) + sheet.proficiencyBonus;
  if (spec && (ABILITIES as string[]).includes(spec)) return abilityMod(sheet.abilities[spec]) + sheet.proficiencyBonus;
  return abilityMod(sheet.abilities.str) + sheet.proficiencyBonus;
}

/** A plain number from a formula ("mod:wis/2" → 1); "max1:" prefix = at least 1. */
export function resolveFeatureNumber(expr: number | string, sheet: CharacterSheet, classKey?: string): number {
  if (typeof expr === 'number') return expr;
  const min1 = expr.startsWith('max1:');
  const n = Number(resolveFeatureFormula(min1 ? expr.slice(5) : expr, sheet, classKey)) || 0;
  return min1 ? Math.max(1, n) : n;
}

/** The action's dice for the character's level (`diceByLevel` beats `dice`), resolved. */
export function featureActionDice(a: Pick<FeatureAction, 'dice' | 'diceByLevel'>, sheet: CharacterSheet, classKey?: string): string {
  let expr = a.dice;
  if (a.diceByLevel) {
    const lvl = classKey ? classLevelOf(sheet, classKey) || sheet.level : sheet.level;
    let bestKey = -1;
    for (const [k, v] of Object.entries(a.diceByLevel)) {
      const n = Number(k);
      if (n <= lvl && n > bestKey) {
        bestKey = n;
        expr = v;
      }
    }
  }
  return expr ? resolveFeatureFormula(expr, sheet, classKey) : '';
}

function rollFormula(dice: string): number {
  try {
    return rollNotation(dice).total;
  } catch {
    return 0;
  }
}

/** A plain number from a formula that may start with a minus ('-2', '-mod:dex'). */
function signedFeatureNumber(expr: number | string, sheet: CharacterSheet, classKey?: string): number {
  if (typeof expr === 'string' && expr.trim().startsWith('-')) return -resolveFeatureNumber(expr.trim().slice(1), sheet, classKey);
  return resolveFeatureNumber(expr, sheet, classKey);
}

/** The value for the character's class level from a `{ level: value }` table (highest level reached). */
function byLevelValue(table: Record<number, string>, sheet: CharacterSheet, classKey?: string): string | undefined {
  const lvl = classKey ? classLevelOf(sheet, classKey) || sheet.level : sheet.level;
  let best = -1;
  let out: string | undefined;
  for (const [k, v] of Object.entries(table)) {
    const n = Number(k);
    if (n <= lvl && n > best) {
      best = n;
      out = v;
    }
  }
  return out;
}

/** Build the ActiveEffect a feature button applies (formulas resolved against the caster's sheet).
 *  `ability`: the ability the player picked for a `pickAbility` button. */
export function buildFeatureEffect(
  a: Pick<FeatureAction, 'label' | 'effect' | 'save' | 'kind'> & Partial<Pick<FeatureAction, 'dice' | 'diceByLevel'>>,
  sheet: CharacterSheet,
  classKey: string | undefined,
  round: number,
  featureName: string,
  ability?: Ability,
): ActiveEffect | undefined {
  const e = a.effect;
  if (!e) return undefined;
  const acExpr = e.acBonusByLevel ? byLevelValue(e.acBonusByLevel, sheet, classKey) : e.acBonus;
  const acBonus =
    acExpr == null
      ? undefined
      : typeof acExpr === 'string' && !acExpr.trim().startsWith('-') && /d/i.test(resolveFeatureFormula(acExpr.replace(/^max1:/, ''), sheet, classKey))
        ? rollFormula(resolveFeatureFormula(acExpr, sheet, classKey))
        : signedFeatureNumber(acExpr, sheet, classKey);
  const scoreExpr = e.abilityScoreByLevel ? byLevelValue(e.abilityScoreByLevel, sheet, classKey) : e.abilityScore;
  const scoreAmount = scoreExpr == null ? 0 : signedFeatureNumber(scoreExpr, sheet, classKey);
  const abName: Record<Ability, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
  const scoreTag = ability && scoreAmount ? ` (${abName[ability]} ${scoreAmount > 0 ? '+' : ''}${scoreAmount})` : '';
  return {
    abilityScoreMod: ability && scoreAmount ? { ability, amount: scoreAmount } : undefined,
    id: '',
    name: (e.name ?? a.label) + scoreTag,
    sourceSheetId: sheet.id,
    condition: e.condition,
    // "{dice}" in a note shows the button's dice at the character's level (Bardic Inspiration d8)
    note: (e.note ?? featureName).replace('{dice}', a.dice || a.diceByLevel ? featureActionDice(a as FeatureAction, sheet, classKey) : ''),
    acBonus: acBonus || undefined,
    acMin: e.acMin,
    acBase: e.acBase,
    resist: e.resist,
    attackRiders: e.attackRiders?.map((r) => ({
      dice: resolveFeatureFormula(r.dice, sheet, classKey),
      type: r.type,
      label: r.label ?? e.name ?? a.label,
      melee: r.melee,
    })),
    retaliate: e.retaliate ? { dice: resolveFeatureFormula(e.retaliate.dice, sheet, classKey), type: e.retaliate.type, always: e.retaliate.always } : undefined,
    rider: e.rider ? { dice: featureActionDice(e.rider, sheet, classKey), type: e.rider.type } : undefined,
    saveAdvantage: e.saveAdvantage,
    endsWhenDown: e.endsWhenDown,
    consumeOnAttack: e.consumeOnAttack,
    endsOnMove: e.endsOnMove,
    rollAdvantage: e.rollAdvantage,
    attackersAdvantage: e.attackersAdvantage,
    attackersAdvantageKeep: e.attackersAdvantage ? true : undefined,
    attackersDisadvantage: e.attackersDisadvantage,
    noOpportunityAttacks: e.noOpportunityAttacks,
    turnDamage: e.turnDamage ? { dice: featureActionDice(e.turnDamage, sheet, classKey), type: e.turnDamage.type } : undefined,
    speedPenalty: e.speedPenalty,
    speedHalf: e.speedHalf,
    noReactions: e.noReactions,
    weakened: e.weakened,
    untilSourceTurnEnds: e.untilEndOfYourTurn && sheet.tokenId ? 1 : undefined,
    critMin: e.critMin,
    endsAfterOwnTurns: e.untilEndOfTurn ? 1 : undefined,
    sourceTokenId: e.untilYourNextTurn || e.untilEndOfYourTurn ? sheet.tokenId || undefined : undefined,
    untilSourceTurnStart: e.untilYourNextTurn && sheet.tokenId ? true : undefined,
    expiresRound: e.rounds ? round + e.rounds : undefined,
    save:
      e.repeat && a.save
        ? { ability: a.save.ability, dc: resolveFeatureDc(a.save.dc, sheet), repeat: e.repeat }
        : undefined,
  };
}
