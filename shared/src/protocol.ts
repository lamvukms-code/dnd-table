import type { MadnessTier } from './madness.js';
import type { FactionStance, InfluenceChange, InfluenceEventKind, WorldFaction, WorldInfluenceState } from './worldInfluence.js';
import type { HordeSettlement, HordeState } from './hordeSwarm.js';
import type { TravelMode, TravelState } from './travel.js';
import type {
  Ability,
  ActiveEffect,
  RollMode,
  SceneLight,
  TurnUsed,
  AttackRange,
  BattleMap,
  CharacterSheet,
  DamagePart,
  DddiceConfig,
  ExternalRoll,
  HomebrewEntry,
  Shop,
  InitiativeEntry,
  MapZone,
  RoomState,
  Statblock,
  Token,
  ConditionType,
  Hazard,
  SheetAction,
  SheetKind,
} from './types.js';
import type { GodsBaneOp, GodsBaneRoomOp } from './godsBane.js';

import type { StatePatch } from './statePatch.js';

export const PROTOCOL_VERSION = 8;

/** Actions sent client -> server. */
export type ClientAction =
  // `role` is a hint only; the server assigns roles (room creator becomes DM).
  | {
      t: 'join';
      name: string;
      role?: 'dm' | 'player';
      participantId?: string;
      secret?: string;
      /** The DM's recording / stream window: joins with the DM's identity but gets the PLAYER view,
       *  can't act, and doesn't count as a connection of that participant. */
      stream?: boolean;
      /** The client applies `patch` events (only what changed since its last push); older clients get full `state`. */
      patch?: boolean;
    }
  | { t: 'setName'; name: string }
  | { t: 'setRole'; participantId: string; role: 'dm' | 'player' }
  /** DM: drop an offline participant from the room list (their sheets stay; they can come back). */
  | { t: 'removeParticipant'; participantId: string }
  | {
      t: 'roll';
      label: string;
      notation: string;
      private?: boolean;
      external?: ExternalRoll;
      /** A d20 below this counts as this (Reliable Talent). */
      d20Min?: number;
      /** A total below this counts as this (Indomitable Might); `floorWhy` names the feature. */
      totalMin?: number;
      floorWhy?: string;
      /** Roll twice and keep the higher total (Savage Attacker on a damage roll with no target): the
       *  feature's name, for the log. `sheetId` = whose once-per-turn use it spends in combat. */
      best2?: { why: string; sheetId?: string };
    }
  /** DM: madness saving throw (WIS + INT mod) for these tokens; a failure stuns and rolls the tier's table. */
  | { t: 'madnessSave'; targetTokenIds: string[]; dc: number; tier: MadnessTier; label?: string }
  /** DM: roll a madness effect straight onto a sheet (no save). */
  | { t: 'madnessRoll'; sheetId: string; tier: MadnessTier }
  /** DM: advance the in-world clock (expires timed madness). */
  | { t: 'passTime'; seconds: number }
  | {
      t: 'damage';
      label: string;
      damageParts: DamagePart[];
      targetTokenId: string;
      // per-part rolled totals + individual die faces (dddice); index-aligned with damageParts
      external?: { total: number; faces: number[] }[];
      // attacker identity, so target-bound riders (Hex/Hunter's Mark) can apply
      attackerSheetId?: string;
      attackerTokenId?: string;
      /** Cast right after a weapon hit (Divine Smite and the other smites): if this actor's latest
       *  attack was a crit on this same target, the dice are rolled as a crit too (like Sneak Attack). */
      afterHit?: boolean;
    }
  | {
      t: 'attack';
      label: string;
      attackNotation: string;
      /** Seeking Spell: on a miss the d20 is rolled once more and the new roll stands. */
      rerollMiss?: boolean;
      /** On a hit: rider effects, each behind an optional save (Cunning Strike, Brutal Strike). */
      onHit?: OnHitEffect[];
      damageParts: DamagePart[];
      /** Unset: an attack with no target picked — the server rolls it and its damage "if it hits". */
      targetTokenId?: string;
      attackerSheetId?: string;
      attackerTokenId?: string;
      /** Melee or ranged delivery (drives Armor of Agathys retaliation, ranged-in-melee). */
      attackRange?: AttackRange;
      /** Range / reach text of the attack ("5 ft", "80/320 ft", "120 ft", a stat-block line): a player's
       *  attack on a target beyond it is refused (see `attackOutOfReach`). */
      rangeText?: string;
      /** Melee reach when it isn't 5 ft (Reach weapon). */
      reachFeet?: number;
      /** Weapon strike or spell attack (cover-reducing feats only apply to weapons). Unset = weapon. */
      attackKind?: 'weapon' | 'spell';
      /** Stat-block action used (monster mechanics tied to one attack: crit range, grapple on hit…). */
      actionName?: string;
      /** Spell attack forced movement on a hit (`save`: only if the target fails it). */
      moveOnHit?: {
        feet?: number;
        dir: 'push' | 'pull' | 'adjacent';
        save?: { ability: Ability; dc: number; largeAdvantage?: boolean };
        collideCondition?: ConditionType;
      };
      /** Effect placed on the target on a critical hit (stunned until your next turn…). */
      effectOnCrit?: ActiveEffect;
      /** Repelling Blast (2024): on a hit, push the target this many feet straight away from the
       *  attacker. Gated server-side to once per attacker turn via `turnUsed.repellingPush`. */
      pushFeetOnHit?: number;
      /** Grappler feat "Punch and Grab" (2024): on a hit, also attempt to grapple the target
       *  (same save-vs-DC resolution as the standalone 'grapple' action). Client gates this to
       *  once per turn via `turnUsed.grapplerComboUsed`; the server doesn't re-check the feat. */
      grappleOnHit?: { dc: number };
      /** Weapon Mastery of the weapon used (the character masters it): applied on hit / miss. */
      mastery?: SheetAction['mastery'];
      /** This is Cleave's extra attack (needs `turnUsed.cleaveReady`, once per turn). */
      cleave?: boolean;
      // When present, the client already rolled (via dddice). On a crit the
      // per-part totals are the homebrew-crit notation's roll.
      external?: {
        attack: ExternalRoll;
        crit?: boolean;
        partTotals?: { total: number; faces: number[] }[]; // index-aligned with damageParts
      };
    }
  // spell / feature effects on a token (conditions, riders, recurring saves)
  | { t: 'applyEffect'; targetTokenId: string; effect: ActiveEffect }
  | { t: 'removeEffect'; tokenId: string; effectId: string }
  | { t: 'setTurnUsed'; tokenId: string; patch: Partial<TurnUsed> }
  /** Test-only: fully clears a token's `turnUsed` (Action/Bonus/Reaction/attack counters/etc.) in
   *  one step — `setTurnUsed`'s patch only merges fields in, it can't clear ones already set. */
  | { t: 'resetTurnUsed'; tokenId: string }
  | { t: 'clearConcentration'; tokenId: string }
  /** DM opens / closes a level-up round (see `RoomState.levelUp`). */
  | { t: 'levelUpOpen' }
  /** DM: turn a monster stance / transformation on or off. */
  | { t: 'stance'; tokenId: string; name: string; on: boolean }
  /** Scene light (no tokenId) or one token's light override (null = follow the scene). DM only. */
  | { t: 'setLight'; light: SceneLight | null; tokenId?: string }
  /**
   * Where a token is while it is being dragged — shown to the other viewers only, never stored.
   * The drop is an ordinary `updateToken` (rules, movement budget, saving). Kept tiny on purpose:
   * relaying the whole room state ~20x/s per drag swamped slow / far-away connections.
   */
  | { t: 'dragPreview'; id: string; x: number; y: number }
  /** DM: set a monster's remaining limbs. */
  | { t: 'setLimbs'; tokenId: string; limbs: number }
  /** DM answers a monster reaction offer: `use` spends the reaction and runs its save / damage on the trigger creature. */
  | { t: 'reactResolve'; id: string; use: boolean }
  /** Try to escape a grapple effect (Athletics / Acrobatics vs its escape DC). */
  | { t: 'escapeGrapple'; tokenId: string; effectId: string }
  /** The token falls `feet` (SRD: 1d6 bludgeoning / 10 ft, max 20d6, lands prone). */
  | { t: 'fall'; tokenId: string; feet: number }
  /** Answer a pick-a-point request: a cell, or `skip`. */
  | { t: 'resolvePick'; id: string; x?: number; y?: number; skip?: boolean }
  /** Place / remove a lingering spell area. */
  | { t: 'addHazard'; hazard: Omit<Hazard, 'id' | 'hitThisTurn'> }
  | { t: 'removeHazard'; id: string }
  /** Answer an Opportunity Attack offer (`used` = the reaction was spent on it). */
  | { t: 'oaResolve'; id: string; used: boolean }
  /** DM: raise a setting moon (null = no moon / it set). */
  | { t: 'setMoon'; moon: { key: string; name: string } | null; /** 2 = the second moon (two up at once). */ slot?: 2 }
  | { t: 'levelUpClose' }
  /** A player claims their level-up: +1 level in `classIndex` (default: first class) and a rolled HP
   *  gain. `external` carries the dddice dice (the 2nd one only when the 1st was a 1 — pity reroll). */
  | { t: 'levelUp'; sheetId: string; classIndex?: number; external?: { first: ExternalRoll; second?: ExternalRoll } }
  // 2024 Unarmed Strike Grapple: server rolls the target's STR/DEX save (its
  // better modifier) vs `dc`; on a failure it gains the Grappled condition from
  // the grappler. `release: true` removes the grapple instead.
  | {
      t: 'grapple';
      targetTokenId: string;
      dc: number;
      label: string;
      sourceSheetId?: string;
      sourceTokenId?: string;
      release?: boolean;
    }
  // cast a save spell: the server rolls the target's save and, on a failure,
  // applies `effectOnFail` (a concentration effect ties to the caster's token).
  | {
      t: 'spellSave';
      targetTokenId: string;
      ability: Ability;
      dc: number;
      label: string;
      effectOnFail?: ActiveEffect;
      // damage dealt if the target fails the save (2024 cantrips: none on a success)
      damageOnFail?: DamagePart[];
      // level 1+ AoE: the target still takes half of `damageOnFail` on a success
      damageHalfOnSave?: boolean;
      /** Same id on every target of one AoE cast → the damage dice are rolled once. */
      aoeId?: string;
      /** Only creatures of these types are affected (others in the area are skipped). */
      onlyTypes?: string[];
      sourceSheetId?: string;
      sourceTokenId?: string;
      /** Forced roll mode for this save (e.g. disadvantage within 5 ft); effects' save advantage still applies. */
      rollMode?: RollMode;
      /** The save is against a spell / magical effect (Magic Resistance). */
      fromSpell?: boolean;
      /** Stat-block action that forced the save (monster mechanics on a failure: swallow…). */
      actionName?: string;
      /** On a failed save: push / pull the target relative to `fromTokenId` (the caster). */
      moveOnFail?: { feet?: number; dir: 'push' | 'pull' | 'adjacent'; fromTokenId: string };
      /** On a failed save: the caster picks a point within `maxFeet` of `fromTokenId` and the target lands there. */
      teleportOnFail?: { maxFeet: number; fromTokenId: string };
    }
  // heal a target token (adds HP, clamped to its max)
  | {
      t: 'heal';
      label: string;
      targetTokenId: string;
      notation: string;
      external?: number;
      sourceSheetId?: string;
    }
  // grant temporary HP (dice or a number); temp HP never stack — the larger pool wins
  | {
      t: 'grantTempHp';
      targetTokenId: string;
      notation: string;
      label: string;
      external?: number;
      sourceSheetId?: string;
      sourceTokenId?: string;
    }
  // take all the target's temporary HP; the character (its sheet) gains it, at most `cap`
  | { t: 'stealTempHp'; targetTokenId: string; sheetId: string; cap: number; label: string }
  // spend one hit die (Short Rest): the server rolls 1dX + CON and heals the sheet
  | { t: 'spendHitDie'; sheetId: string; die: number }
  | { t: 'clearLog' }
  | { t: 'updateMap'; patch: Partial<BattleMap> }
  /** Cells the party's tokens now see (dynamic fog's explored memory). */
  | { t: 'fogExplore'; cells: number[] }
  /** Open / close a door wall. */
  | { t: 'toggleDoor'; wallId: string }
  // scenes (DM)
  | { t: 'sceneCreate'; name?: string }
  | { t: 'sceneActivate'; id: string }
  | { t: 'sceneRename'; id: string; name: string }
  | { t: 'sceneDuplicate'; id: string }
  | { t: 'sceneDelete'; id: string }
  | { t: 'updateDddice'; patch: Partial<DddiceConfig> }
  | { t: 'addToken'; token: Partial<Token> }
  | { t: 'copyToken'; id: string; x: number; y: number }
  | { t: 'updateToken'; id: string; patch: Partial<Token> }
  | { t: 'removeToken'; id: string }
  /** The character's token art (owner or DM): a library entry, an uploaded picture, or neither = no picture.
   *  Goes onto its token now if it has one, and onto the token it is placed with later. */
  | { t: 'setSheetLook'; sheetId: string; libId?: string; imageUrl?: string }
  // movement tracker: snap a token back to its turn-start position / grant Dash
  | { t: 'resetTokenMove'; id: string }
  /** Dash: +Speed of movement this turn. In combat it spends the token's Action (or Bonus Action, `cost`);
   *  a player can't Dash with that already spent (the DM can, to override). */
  | { t: 'tokenDash'; id: string; cost?: 'action' | 'bonus' }
  /** Soundboard: play a clip for the whole table (a looping clip toggles on / off). */
  | { t: 'sbPlay'; id: string }
  /** Soundboard: stop one looping clip, or (no id) everything playing. */
  | { t: 'sbStop'; id?: string }
  /** Soundboard (DM): edit a clip / remove it / let players press the clips. Upload: POST /soundboard/upload. */
  | { t: 'sbUpdate'; id: string; patch: { name?: string; emoji?: string; volume?: number; loop?: boolean } }
  | { t: 'sbRemove'; id: string }
  /** DM: play one storytelling cue (STORY_CUES id) for the whole table. Stopped by `sbStop` like the clips. */
  | { t: 'storyFx'; cue: string }
  | { t: 'sbMove'; id: string; to: number }
  | { t: 'sbSettings'; playersCanPlay: boolean }
  /** Standard actions of a turn (the client spends the economy): Dodge, Disengage, Hide (a Stealth roll vs
   *  DC 15; `external` = dddice result of `notation`) and Help (an ally's next attack on `targetTokenId`
   *  has advantage). */
  | {
      t: 'turnAction';
      tokenId: string;
      kind: 'dodge' | 'disengage' | 'hide' | 'help';
      targetTokenId?: string;
      notation?: string;
      external?: ExternalRoll;
    }
  | { t: 'initSet'; entries: InitiativeEntry[] }
  | { t: 'initRollAll' }
  | { t: 'initNext' }
  | { t: 'initPrev' }
  | { t: 'initReset' }
  /** Swap two ADJACENT player-character entries' turn order (drag & drop on the initiative bar).
   *  Any participant can call this (not just the DM) — the server only allows it between two
   *  entries that are both linked to a character sheet and sit next to each other, so a monster's
   *  turn timing relative to the party can never be reordered this way. */
  | { t: 'initSwapAdjacent'; entryIdA: string; entryIdB: string }
  /** Alert: trade initiative with a willing ally (own character with the feat, or the DM), before anyone in the trade has acted. */
  | { t: 'initAlertSwap'; entryIdA: string; entryIdB: string }
  /** DM: change / drop / add ONE entry. (Sending the whole list back loses rolls that landed meanwhile.) */
  | { t: 'initEdit'; id: string; initiative: number }
  | { t: 'initRemove'; id: string }
  | { t: 'initAdd'; name: string; initiative: number }
  /** `rollMissing`: characters on the map with no entry yet get one rolled first. */
  | { t: 'initStart'; rollMissing?: boolean }
  /** DM only: put the initiative list in this order (entry ids, a permutation of the list). In combat
   *  a new first entry takes the turn now; who still acts this round follows from the position. */
  | { t: 'initReorder'; order: string[] }
  /** DM only: shuffle the order (in combat: active stays, nobody gains or loses a turn this round). */
  | { t: 'initShuffle' }
  // DM answers the "use this legendary/lair action?" prompt (see `DmPrompt`)
  | { t: 'dmPromptUse'; actionId?: string }
  | { t: 'dmPromptDismiss' }
  // roll initiative for oneself from the character sheet (goes through dddice)
  | {
      t: 'rollInitiative';
      name: string;
      mod: number;
      tokenId?: string;
      external?: ExternalRoll;
      /** Advantage / disadvantage the sheet worked out (Feral Instinct, the moon, a right-click pick). */
      rollMode?: RollMode;
    }
  // DM rolls initiative for a chosen group of tokens, silently (no dddice, no log)
  | { t: 'rollInitiativeGroup'; tokenIds: string[] }
  // `base`: the server copy the edit started from — fields unchanged from it keep the server's value
  | { t: 'upsertSheet'; sheet: CharacterSheet; base?: CharacterSheet }
  | { t: 'removeSheet'; id: string }
  /** DM: who owns a sheet, what kind it is, whether players may see it. */
  | { t: 'setSheetMeta'; id: string; ownerId?: string; kind?: SheetKind; hiddenFromPlayers?: boolean }
  // bestiary (DM only)
  | { t: 'bestiaryUpsert'; statblock: Statblock }
  | { t: 'bestiaryRemove'; id: string }
  | { t: 'bestiaryReplaceAll'; entries: Statblock[] }
  | { t: 'homebrewUpsert'; entry: HomebrewEntry }
  | { t: 'homebrewRemove'; id: string }
  // world influence (DM only, see worldInfluence.ts)
  /** Replace the whole tracker (seed from campaign data / import). Points are re-balanced to the total. */
  | { t: 'worldInfluenceReplace'; state: Partial<WorldInfluenceState> }
  /** Add a faction (its `points` are taken from the others) or edit one's name/colour/flags (points kept). */
  | { t: 'worldFactionUpsert'; faction: WorldFaction }
  | { t: 'worldFactionRemove'; id: string }
  | { t: 'worldRelationSet'; a: string; b: string; stance: FactionStance }
  | { t: 'worldInfluenceApply'; label: string; kind: InfluenceEventKind; changes: InfluenceChange[]; react?: boolean }
  | { t: 'worldInfluenceUndo' }
  | { t: 'worldInfluenceSettings'; reactionPct: number }
  // horde swarm (DM only, see hordeSwarm.ts)
  | { t: 'hordeReplace'; state: Partial<HordeState> }
  /** Add or edit a settlement's name / decay / note (supplies only when adding; use hordeSupplies after). */
  | { t: 'hordeSettlementUpsert'; settlement: HordeSettlement }
  | { t: 'hordeSettlementRemove'; id: string }
  /** One night of the swarm (one per party long rest); `defended` = settlements the party fights for. */
  | { t: 'hordeNight'; defended: string[]; label?: string }
  | { t: 'hordeAdjust'; delta: number; label?: string }
  | { t: 'hordeSupplies'; changes: { settlementId: string; delta: number }[]; label?: string }
  | { t: 'hordeSettings'; decay: number }
  | { t: 'hordeUndo' }
  // travel & cinematics (DM only, see travel.ts)
  /** Replace the places / encounter tables / map (the DM's editor). */
  | { t: 'travelSet'; state: TravelState }
  /** Start a journey to a place; time passes `hours`. `fromId` defaults to where the party is. */
  | { t: 'travelStart'; toId: string; fromId?: string; hours: number; mode: TravelMode }
  /** Roll for a random encounter on the road (a table id, else the destination's table). */
  | { t: 'travelEncounter'; tableId?: string }
  /** Carry on after an encounter stop. */
  | { t: 'travelResume' }
  /** End the animation now; `arrive` = the party reached the destination (switches to its scene). */
  | { t: 'cinematicEnd'; arrive?: boolean }
  /** The rest animation for everyone (the party rest itself is applied as before). */
  | { t: 'restCinematic'; rest: 'short' | 'long' }
  // shops: the DM edits / restocks, players buy from open ones (see shop.ts)
  | { t: 'shopUpsert'; shop: Shop }
  | { t: 'shopRemove'; id: string }
  | { t: 'shopRestock'; id: string }
  | { t: 'shopBuy'; shopId: string; itemId: string; sheetId: string; qty: number }
  /** Voice activity from the sender's own mic (relayed, never stored). */
  | { t: 'speaking'; on: boolean }
  /** Hide / show my real name on the speaker cards. */
  | { t: 'setAnon'; anon: boolean }
  | { t: 'spawnStatblock'; id: string; x: number; y: number; rollHp?: boolean; hidden?: boolean }
  /** A monster's summon action: roll `count`, place that many of the stat block around it and
   *  (in combat) give them the summoner's initiative, acting right after it. DM only. */
  | { t: 'summon'; tokenId: string; statblockId: string; count: string; label?: string; hidden?: boolean }
  /** Drag a character sheet's chip onto the map: reuses its existing token if that token is
   *  already on the active scene, otherwise spawns a fresh one there (e.g. after switching maps)
   *  and re-links the sheet to it. DM or the sheet's own owner only. */
  | { t: 'placeSheetToken'; sheetId: string; x: number; y: number }
  /** Bring every player character that has no token on the active scene onto it, on free
   *  squares around (x, y) — re-using a same-named token already there. DM only. */
  | { t: 'placeParty'; x: number; y: number }
  /** Hand an inventory item (or `quantity` of a stack) from one character to another. The giver's
   *  owner or the DM; the item arrives unequipped and unattuned. */
  | { t: 'giveItem'; fromSheetId: string; itemId: string; toSheetId: string; quantity?: number }
  /** Token library: put an entry on the active map / take it out of the library. */
  | { t: 'tokenLibPlace'; id: string; x: number; y: number }
  | { t: 'tokenLibRemove'; id: string }
  // map zones (DM only) — a drawn region on the active scene's map + its read-aloud/DM text
  | { t: 'zoneUpsert'; zone: MapZone }
  | { t: 'zoneRemove'; id: string }
  /** Homebrew God's Bane party artifact — DM config / membership, the blade token, Cleaving Causality. */
  | { t: 'godsBane'; op: GodsBaneOp | GodsBaneRoomOp };

/** Events sent server -> client. */
export type ServerEvent =
  | { t: 'welcome'; participantId: string; secret?: string; protocol: number; state: RoomState }
  | { t: 'state'; state: RoomState }
  /** Slow-changing, large collections (bestiary: DM only; homebrew: role-filtered) are NOT part of
   *  every `state` push — they ride in their own event, sent before the first state and again only when
   *  they actually change. `state.bestiary` / `state.homebrew` arrive empty; the client splices these in. */
  | { t: 'static'; bestiary?: Statblock[]; homebrew?: HomebrewEntry[] }
  | { t: 'dragPreview'; id: string; x: number; y: number }
  /** Who is talking right now (participant ids), sent whenever it changes. */
  | { t: 'speaking'; ids: string[] }
  /** Soundboard: play this one-shot clip now (`by` = who pressed it). Looping clips ride in `state.soundboard.looping`. */
  | { t: 'sfx'; id: string; by: string }
  /** DM's storytelling cue (STORY_CUES id): every screen synthesises it now. */
  | { t: 'storyFx'; cue: string }
  /** Soundboard: stop every one-shot clip still playing. */
  | { t: 'sfxStop' }
  /** Only what changed since this client's last push (see statePatch.ts). */
  | ({ t: 'patch' } & StatePatch)
  | { t: 'error'; message: string };

export interface ClientEnvelope {
  id?: string;
  action: ClientAction;
}

/** Something that happens to the target when an attack hits (after the damage), maybe behind a save. */
export interface OnHitEffect {
  label: string;
  save?: { ability: import('./types.js').Ability; dc: number };
  /** Placed on a failed save (or always without one). */
  effect?: import('./types.js').ActiveEffect;
  /** Pushed this many feet away from the attacker on a failed save (or always). */
  pushFeet?: number;
  /** Shown in the log (Withdraw, Sundering Blow…). */
  note?: string;
  /** Put on the attacker on a failed save (or always): an effect of the same name from the same
   *  source is replaced, so gains don't stack. */
  selfEffect?: import('./types.js').ActiveEffect;
  /** On a failed save: roll this, the target loses that many HP (of `type`) and the attacker heals it. */
  drain?: { dice: string; type: string };
  /** On a failed save: the attacker takes all the target's temporary HP, keeping at most this many. */
  stealTempHp?: number;
  /** A second effect placed on the target on a failed save (lasts on its own terms). */
  extraEffect?: import('./types.js').ActiveEffect;
}
