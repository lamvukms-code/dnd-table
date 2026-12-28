import {
  passiveUnarmedDie,
  eyeAmmo,
  eyeBeamDice,
  eyeCount,
  eyeShots,
  fireEye,
  reloadEyes,
  sacrificeEye,
  attackOutOfReach,
  actionDamageParts,
  activePassives,
  byLevel,
  classLevelOf,
  buildFeatureEffect,
  featureActionBlocked,
  defaultAnchor,
  featureActionDice,
  parseArea,
  resolveFeatureAttack,
  resolveFeatureDc,
  creatureTypeMatches,
  resolveFeatureFormula,
  resolveFeatureNumber,
  monkFocusMax,
  rollNotation,
  conditionRollMode,
  d20Check,
  skillBonus,
  tokenConditions,
  wildShapeMax,
  type Ability,
  type CharacterSheet,
  type FeatureAction,
  type SheetAction,
  isPartySide,
} from '@dnd-table/shared';
import { confirmAllyTarget } from '../../attackGuard.js';
import { useStore } from '../../store.js';
import { HoverPop } from './HoverPop.js';

/** Buttons sharing a `perTurn` key: the turn ("round|turnIndex") each was last used in, per character. */
const usedThisTurn = new Map<string, string>();
/** Buttons sharing an `oncePerTarget` key: the round each target was last hit in, per character. */
const hitTargets = new Map<string, number>();
// a combat that ends (or starts) clears both: the limits are per combat
let wasRunning = !!useStore.getState().room?.initiative.running;
useStore.subscribe((st) => {
  const running = !!st.room?.initiative.running;
  if (running !== wasRunning) {
    usedThisTurn.clear();
    hitTargets.clear();
  }
  wasRunning = running;
});
const ABILITY_ASK: Record<string, Ability> = { str: 'str', dex: 'dex', con: 'con', int: 'int', wis: 'wis', cha: 'cha' };

interface Props {
  sheet: CharacterSheet;
  /** The rules text of one button, shown in its hover pop-up (above the cost / dice / DC line). */
  info?: (a: FeatureAction) => string | undefined;
  /** Class key the feature belongs to ("fighter", "jaeger"…) — `lvl` in formulas is the level in it. */
  classKey?: string;
  featureName: string;
  actions: FeatureAction[];
  /** The sheet's current target (the "🎯 Mục tiêu" bar). */
  targetId?: string;
  /** Spend `n` uses (default 1) of the feature's own pool, saving `extra` sheet changes in the same edit; false = cancelled. */
  spendUse?: (n?: number, extra?: Partial<CharacterSheet>) => boolean;
  /** Save sheet changes a button makes (Focus Points, slots) when it spends no use. */
  patch?: (p: Partial<CharacterSheet>) => void;
  /** Uses left in the pool (Lay On Hands' HP). */
  usesLeft?: number;
  /** A weapon-style feature attack was rolled (armed riders it carried are now spent). */
  onWeaponFired?: () => void;
  /** Put the character in a form (or out of it: undefined) — a 'form' button. */
  setForm?: (form: string | undefined) => void;
}

/** The token effect that lets the next eye shot skip its Bonus Action (right after a Reload). */
const FREE_SHOT_EFFECT = 'Bắn ngay sau khi nạp';

/** Buttons a feature declares in local data, run through the app's usual attack / save / area flows. */
export function FeatureActions({ sheet, info, classKey, featureName, actions, targetId, spendUse, patch, usesLeft, onWeaponFired, setForm }: Props) {
  const send = useStore((s) => s.send);
  const attackRoll = useStore((s) => s.attackRoll);
  const damageRoll = useStore((s) => s.damageRoll);
  const healRoll = useStore((s) => s.healRoll);
  const rollDice = useStore((s) => s.rollDice);
  const beginAoe = useStore((s) => s.beginAoe);
  const spendEconomy = useStore((s) => s.spendEconomy);
  const tokenDash = useStore((s) => s.tokenDash);
  const round = useStore((s) => s.room?.initiative.round ?? 1);
  const turnIndex = useStore((s) => s.room?.initiative.turnIndex ?? 0);
  const inCombat = useStore((s) => !!s.room?.initiative.running);
  const tokens = useStore((s) => s.room?.tokens ?? []);
  const sheets = useStore((s) => s.room?.sheets ?? []);
  if (!actions.length) return null;
  /** The party's side: a character's token or one a player controls. */
  const isAlly = (id: string) => {
    const t = tokens.find((x) => x.id === id);
    return !!t && isPartySide(t, sheets);
  };

  function run(a: FeatureAction) {
    if (a.kind === 'form') {
      const on = !!a.form && (sheet.activeForm ?? '').toLowerCase() === a.form.toLowerCase();
      if (!on && (a.spendsUse ?? true) && spendUse && !spendUse()) return;
      if (!on && a.cost && !spendEconomy(sheet.tokenId, a.cost)) return;
      setForm?.(on ? undefined : a.form);
      return;
    }
    const self = sheet.tokenId;
    // a great eye: armed now (one use), spent by the next button that would sacrifice an eye
    if (a.greatEye) {
      if (sheet.greatEyeArmed) return useStore.setState({ error: `${a.label}: đã có một con mắt cấp ${sheet.greatEyeArmed} đang chờ (bấm biến thể để dùng).` });
      const all = byLevel(a.greatEye.levels, classLevelOf(sheet, classKey ?? 'warlock') || sheet.level) ?? [];
      const levels = all.filter((x) => !(sheet.greatEyeUsed ?? []).includes(x));
      if (!all.length) return useStore.setState({ error: `${a.label}: chưa có ở cấp này.` });
      if (!levels.length) return useStore.setState({ error: `${a.label}: đã dùng hết (${all.join(', ')}) — hồi khi long rest.` });
      let lv = levels[levels.length - 1];
      if (levels.length > 1) {
        const raw = window.prompt(`${a.label}: dùng con mắt cấp mấy? (còn ${levels.join(', ')} — mỗi cấp một lần mỗi long rest)`, String(lv));
        lv = Number(raw);
        if (!raw || !levels.includes(lv)) return;
      }
      const armed = { greatEyeArmed: lv, greatEyeUsed: [...(sheet.greatEyeUsed ?? []), lv] };
      if (spendUse && !spendUse(1, armed)) return;
      if (!spendUse) patch?.(armed);
      send({ t: 'roll', label: `${sheet.name} · ${a.label}: con mắt cấp ${lv} chờ cho biến thể kế tiếp (không hy sinh mắt)`, notation: '0' });
      return;
    }
    // an armed great eye goes instead of a pact eye (asked: not every eye button is a variant), and
    // the button counts its level instead of the slot level
    if (a.spendsEye && sheet.greatEyeArmed) {
      if (window.confirm(`${a.label}: dùng con mắt cấp ${sheet.greatEyeArmed} đang chờ (không hy sinh mắt)?`)) {
        if (sheet.pactSlots) sheet = { ...sheet, pactSlots: { ...sheet.pactSlots, level: sheet.greatEyeArmed } };
      } else sheet = { ...sheet, greatEyeArmed: 0 };
    }
    // resources the button moves (Focus Points, Pact slots, Wild Shape ⇄ slot)
    const extra = resourcePatch(a, sheet);
    if (typeof extra === 'string') return useStore.setState({ error: `${a.label}: ${extra}` });
    if (a.restorePact || a.convert) {
      if ((a.spendsUse ?? true) && spendUse) {
        if (!spendUse(1, extra)) return;
      } else patch?.(extra);
      send({ t: 'roll', label: `${sheet.name} · ${a.label}`, notation: '0' });
      return;
    }
    // Action Surge: one more Action this turn
    if (a.kind === 'surge') {
      if (!self) return useStore.setState({ error: 'Nhân vật chưa có token trên bản đồ.' });
      if ((a.spendsUse ?? true) && spendUse && !spendUse()) return;
      send({ t: 'setTurnUsed', tokenId: self, patch: { action: false, attacks: 0 } });
      send({ t: 'roll', label: `${sheet.name} · ${a.label}: thêm 1 Action lượt này`, notation: '0' });
      return;
    }
    // Lay On Hands: the player picks how many HP from the pool (the current target, or themself)
    if (a.kind === 'poolHeal') {
      const who = targetId || self;
      if (!who) return useStore.setState({ error: 'Chọn mục tiêu ở ô 🎯 Mục tiêu (hoặc gắn token cho nhân vật).' });
      const left = usesLeft ?? 0;
      const raw = window.prompt(
        a.poolDie ? `${a.label}: dùng bao nhiêu viên ${a.poolDie}? (còn ${left})` : `${a.label}: hồi bao nhiêu HP? (còn ${left} trong quỹ)`,
        String(a.poolDie ? Math.min(left, 1) : Math.min(left, 10)),
      );
      const n = Math.floor(Number(raw));
      if (!raw || !Number.isFinite(n) || n <= 0) return;
      if (spendUse && !spendUse(n)) return;
      if (a.cost && !spendEconomy(self, a.cost)) return;
      void healRoll(`${sheet.name} · ${a.label} (${a.poolDie ? `${n}${a.poolDie}` : `${n} HP`})`, a.poolDie ? `${n}${a.poolDie}` : String(n), who, sheet.id);
      return;
    }
    const tgt = a.target === 'self' ? self : targetId || undefined;
    const needsTarget =
      a.kind !== 'summon' &&
      (a.kind === 'attack' || a.kind === 'damage' || a.kind === 'save' || a.kind === 'drain' || a.kind === 'stealTempHp' || ((a.kind === 'effect' || (a.kind === 'heal' && !a.area) || a.kind === 'tempHp') && a.target !== 'self'));
    if (needsTarget && !tgt) {
      useStore.setState({ error: 'Chọn mục tiêu ở ô 🎯 Mục tiêu trước.' });
      return;
    }
    if (a.kind !== 'aoe' && !self && (a.kind === 'attack' || a.kind === 'summon' || a.kind === 'zone' || (a.kind === 'heal' && a.area) || a.target === 'self')) {
      useStore.setState({ error: 'Nhân vật chưa có token trên bản đồ.' });
      return;
    }
    // an attack feature must reach its target (melee: 5 ft; ranged: its range when the feature gives one)
    const featRangeText = a.kind === 'attack' && a.rangeFeet ? (a.range === 'ranged' ? `${a.rangeFeet}/${a.rangeFeet} ft` : `${a.rangeFeet} ft`) : undefined;
    if (a.kind === 'attack' && tgt && self) {
      const why = attackOutOfReach(
        { attackRange: a.range ?? 'melee', rangeText: featRangeText ?? (a.range === 'ranged' ? undefined : '5 ft') },
        tokens.find((t) => t.id === self),
        tokens.find((t) => t.id === tgt),
      );
      if (why) {
        if (!useStore.getState().isDm()) return useStore.setState({ error: `${a.label}: ${why}.` });
        if (!window.confirm(`${a.label}: ${why}. Vẫn đánh?`)) return;
      }
    }
    if (a.kind === 'attack' && !confirmAllyTarget(tgt, self)) return;
    // a button that belongs to a dance / stance: only while its effect is on the character's token
    {
      const why = featureActionBlocked(a, sheet, tokens.find((t) => t.id === self)?.effects);
      if (why) return useStore.setState({ error: `${a.label}: ${why}.` });
    }
    if (a.dash && !self) return useStore.setState({ error: 'Nhân vật chưa có token trên bản đồ.' });
    // once per turn for a group of buttons (in combat)
    const turnKey = `${sheet.id}|${a.perTurn}`;
    const turnNow = `${round}|${turnIndex}`;
    if (a.perTurn && inCombat && usedThisTurn.get(turnKey) === turnNow) {
      return useStore.setState({ error: `${a.label}: lượt này đã dùng rồi (mỗi lượt 1 lần).` });
    }
    // once per target per combat for a group of buttons: ask before a second time
    const tgtKey = `${sheet.id}|${a.oncePerTarget}|${tgt}`;
    if (a.oncePerTarget && inCombat && tgt) {
      const at = hitTargets.get(tgtKey);
      if (at != null && at <= round && !window.confirm(`${a.label}: mục tiêu này đã bị dùng trong trận này (vòng ${at}). Chỉ dùng lại nếu lần trước nó save thành công. Vẫn dùng?`)) return;
    }
    // which ability the button works on
    let ability: Ability | undefined;
    if (a.pickAbility) {
      const raw = window.prompt(`${a.label}: chỉ số nào? (str, dex, con, int, wis, cha)`, 'dex');
      ability = ABILITY_ASK[(raw ?? '').trim().toLowerCase().slice(0, 3)];
      if (!ability) return;
    }
    // Dash pays its own Action / Bonus Action and gives the token its Speed again this turn
    // a free shot right after a Reload (a feature passive): the eye fires without its Bonus Action
    const freeShot = a.eyes === 'fire' ? tokens.find((t) => t.id === self)?.effects?.find((e) => e.name === FREE_SHOT_EFFECT && e.sourceSheetId === sheet.id) : undefined;
    if (freeShot && self) send({ t: 'removeEffect', tokenId: self, effectId: freeShot.id });
    if (a.dash && (a.cost === 'action' || a.cost === 'bonus')) {
      if (!tokenDash(self!, a.cost)) return;
    } else if (a.cost && !freeShot && !spendEconomy(self, a.cost)) return;
    if ((a.spendsUse ?? true) && spendUse) {
      if (!spendUse(1, extra)) return;
    } else if (Object.keys(extra).length) patch?.(extra);
    if (a.perTurn && inCombat) {
      // a feature asking for the same group on two turns in a row (one free weapon attack on the second)
      const prevRound = Number((usedThisTurn.get(turnKey) ?? '').split('|')[0]);
      const cycle = activePassives(sheet).find((x) => x.passive.fullCycle === a.perTurn);
      if (cycle && prevRound === round - 1) send({ t: 'roll', label: `${sheet.name} · ${cycle.feature.name}: dùng 2 lượt liên tiếp — được 1 đòn vũ khí miễn phí lượt này (không tốn action)`, notation: '0' });
      usedThisTurn.set(turnKey, turnNow);
    }
    if (a.oncePerTarget && inCombat && tgt) hitTargets.set(tgtKey, round);

    const label = `${sheet.name} · ${a.label}`;
    const tgtName = tokens.find((t) => t.id === tgt)?.label;
    const dice = featureActionDice(a, sheet, classKey);
    const parts = dice ? [{ dice, type: a.type ?? '' }] : [];
    const effect = () => buildFeatureEffect(a, sheet, classKey, round, featureName, ability);
    const selfToken = tokens.find((t) => t.id === self);
    // a cost paid in HP (rolled now, on the character's own token)
    if (a.selfHpLoss && self) {
      const loss = resolveFeatureFormula(a.selfHpLoss, sheet, classKey);
      void damageRoll(`${label}: cái giá (mất HP)`, [{ dice: loss, type: '' }], self, { sheetId: sheet.id, tokenId: self });
    }

    // a skill check rolled with the button (a song sung with Performance)
    if (a.check) {
      const cond = conditionRollMode(tokenConditions(selfToken), 'check');
      const tag = cond.mode === 'disadvantage' ? ` (bất lợi · ${cond.reasons.join(', ')})` : '';
      const skill = a.check.charAt(0).toUpperCase() + a.check.slice(1);
      void rollDice(`${label}: ${skill}${tag}`, d20Check(skillBonus(sheet, a.check), cond.mode));
    }
    switch (a.kind) {
      case 'attack': {
        const bonus = resolveFeatureAttack(a.attack, sheet);
        if (a.eyes === 'fire' || a.eyes === 'reaction') {
          // one eye fires every shot it holds: separate beams, each its own attack roll
          const shot = fireEye(sheet, a.eyes === 'reaction');
          const beams = typeof shot === 'string' ? 0 : shot.beams;
          for (let i = 0; i < beams; i++)
            void attackRoll({
              label: `${label}${beams > 1 ? ` (tia ${i + 1}/${beams})` : ''}${tgtName ? ` → ${tgtName}` : ''}`,
              attackBonus: bonus,
              rollMode: 'normal',
              damageParts: [{ dice: eyeBeamDice(sheet), type: a.type ?? 'necrotic' }],
              targetTokenId: tgt!,
              attackerSheetId: sheet.id,
              attackerTokenId: self,
              attackRange: 'ranged',
              attackKind: 'spell',
              rangeText: featRangeText,
            });
          break;
        }
        // A weapon-style strike (claws, mutated arms…) picks up Rage, feature riders and armed riders
        // exactly like an equipped weapon row does.
        const row: SheetAction = {
          id: `feat:${a.label}`,
          name: a.label,
          actionType: a.cost === 'bonus' ? 'bonus' : 'action',
          attackBonus: bonus,
          damage: dice,
          damageType: (a.unarmedType ? passiveUnarmedDie(sheet)?.type : undefined) ?? a.type ?? '',
          attackKind: 'weapon',
          attackRange: a.range ?? 'melee',
          source: 'weapon',
        } as SheetAction;
        void attackRoll({
          label: `${label}${tgtName ? ` → ${tgtName}` : ''}`,
          attackBonus: bonus,
          rollMode: 'normal',
          damageParts: a.weapon ? actionDamageParts(sheet, row, selfToken?.effects) : parts,
          targetTokenId: tgt!,
          attackerSheetId: sheet.id,
          attackerTokenId: self,
          attackRange: a.range ?? 'melee',
          attackKind: 'weapon',
          rangeText: featRangeText ?? (a.range === 'ranged' ? undefined : '5 ft'),
        });
        if (a.weapon) onWeaponFired?.();
        break;
      }
      case 'summon': {
        const s = a.summon;
        if (!s) return;
        const hp = Math.max(1, resolveFeatureNumber(s.hp, sheet, classKey));
        send({
          t: 'addToken',
          token: {
            label: s.label,
            x: (selfToken?.x ?? 0) + 1,
            y: selfToken?.y ?? 0,
            color: s.color ?? '#d8c27a',
            armorClass: resolveFeatureNumber(s.ac, sheet, classKey),
            maxHp: hp,
            currentHp: hp,
          },
        });
        break;
      }
      case 'damage':
        void damageRoll(`${label}${tgtName ? ` → ${tgtName}` : ''}`, parts, tgt!, { sheetId: sheet.id, tokenId: self });
        break;
      case 'heal': {
        const spec = a.area ? parseArea(a.area) : null;
        if (!spec) {
          void healRoll(label, dice || '0', tgt!, sheet.id);
          break;
        }
        // one roll heals every ally caught in the area
        beginAoe({
          label,
          spec,
          anchor: defaultAnchor(spec, a.rangeFeet ?? 0, !a.rangeFeet),
          casterTokenId: self,
          rangeFeet: a.rangeFeet ?? 0,
          onConfirm: (ids) => {
            let n = 0;
            try {
              n = rollNotation(dice || '0').total;
            } catch {
              n = 0;
            }
            const allies = ids.filter(isAlly);
            for (const id of allies) void healRoll(`${label} (${dice} = ${n})`, String(n), id, sheet.id);
            if (!allies.length) useStore.setState({ error: `${a.label}: không có đồng minh nào trong vùng.` });
          },
        });
        break;
      }
      case 'zone': {
        const spec = parseArea(a.area);
        if (!spec) {
          useStore.setState({ error: `${a.label}: dữ liệu vùng chưa đúng ("${a.area ?? ''}").` });
          return;
        }
        const z = a.zone ?? {};
        const anchor = defaultAnchor(spec, a.rangeFeet ?? 0, !a.rangeFeet);
        beginAoe({
          label,
          spec,
          anchor,
          casterTokenId: self,
          rangeFeet: a.rangeFeet ?? 0,
          allowEmpty: true,
          onConfirm: (_ids, _aoeId, where) => {
            if (!where) return;
            send({
              t: 'addHazard',
              hazard: {
                label: z.label ?? a.label,
                cx: where.origin.x,
                cy: where.origin.y,
                radiusFt: spec.size,
                save: a.save?.ability ?? 'dex',
                dc: a.save ? resolveFeatureDc(a.save.dc, sheet) : 0,
                dice: dice || '',
                type: a.type ?? '',
                halfOnSave: a.save?.halfOnSave,
                noSave: !a.save,
                ignoreResist: z.ignoreResist,
                spare: z.spare,
                blindInside: z.blindInside,
                untilRound: z.rounds && inCombat ? round + z.rounds : undefined,
                area: { spec, anchor, origin: where.origin, aim: where.aim, span: where.span },
                sourceTokenId: self,
                sourceSheetId: sheet.id,
              },
            });
          },
        });
        break;
      }
      case 'drain': {
        // the target loses what was rolled and the character heals the same
        let n = 0;
        try {
          n = rollNotation(dice || '0').total;
        } catch {
          n = 0;
        }
        void damageRoll(`${label} (${dice} = ${n})${tgtName ? ` → ${tgtName}` : ''}`, [{ dice: String(n), type: a.type ?? '' }], tgt!, { sheetId: sheet.id, tokenId: self });
        if (self && n > 0) void healRoll(`${label}: hồi ${n}`, String(n), self, sheet.id);
        break;
      }
      case 'stealTempHp':
        send({ t: 'stealTempHp', targetTokenId: tgt!, sheetId: sheet.id, cap: Math.max(0, resolveFeatureNumber(a.tempHpCap ?? '999', sheet, classKey)), label });
        break;
      case 'tempHp':
        send({ t: 'grantTempHp', targetTokenId: tgt!, notation: dice || '0', label, sourceSheetId: sheet.id });
        {
          const fx = effect();
          if (fx) send({ t: 'applyEffect', targetTokenId: tgt!, effect: fx });
        }
        break;
      case 'effect': {
        if (a.eyes === 'reload') send({ t: 'roll', label: `${label}: nạp đầy ${eyeCount(sheet)} mắt`, notation: '0' });
        // a passive: one eye may fire at once, as part of the Reload (no Bonus Action)
        if (a.eyes === 'reload' && self && activePassives(sheet).some((p) => p.passive.reloadFreeShot)) {
          send({ t: 'applyEffect', targetTokenId: self, effect: { id: '', name: FREE_SHOT_EFFECT, sourceSheetId: sheet.id, sourceTokenId: self, untilSourceTurnStart: true, note: 'Bấm bắn một mắt: không tốn Bonus Action (một lần)' } });
          send({ t: 'roll', label: `${label}: một mắt bắn ngay được (bấm nút bắn — không tốn Bonus Action)`, notation: '0' });
        }
        if (a.say) send({ t: 'roll', label: `${label}${tgtName ? ` → ${tgtName}` : ''}: ${a.say.replace(/\{([^}]+)\}/g, (_, t: string) => String(resolveFeatureNumber(t, sheet, classKey)))}`, notation: '0' });
        const fx = effect();
        // the same effect again on the same token replaces the old one (gains don't stack)
        const prev = tokens.find((t) => t.id === tgt)?.effects?.find((x) => fx && x.name === fx.name && x.sourceSheetId === sheet.id);
        if (fx && prev && tgt) send({ t: 'removeEffect', tokenId: tgt, effectId: prev.id });
        if (fx) send({ t: 'applyEffect', targetTokenId: tgt!, effect: fx });
        // a second effect from the same button (Reckless Attack)
        const fx2 = a.extraEffect ? buildFeatureEffect({ ...a, effect: a.extraEffect }, sheet, classKey, round, featureName) : undefined;
        if (fx2) send({ t: 'applyEffect', targetTokenId: tgt!, effect: fx2 });
        break;
      }
      case 'save':
        send({
          t: 'spellSave',
          targetTokenId: tgt!,
          ability: a.save!.ability,
          dc: resolveFeatureDc(a.save!.dc, sheet),
          label: `${label}${tgtName ? ` → ${tgtName}` : ''}`,
          damageOnFail: parts.length ? parts : undefined,
          damageHalfOnSave: a.save!.halfOnSave,
          sourceSheetId: sheet.id,
          effectOnFail: effect(),
        });
        break;
      case 'aoe': {
        const spec = parseArea(a.area);
        if (!spec) {
          useStore.setState({ error: `${a.label}: dữ liệu vùng chưa đúng ("${a.area ?? ''}").` });
          return;
        }
        if (!a.save) {
          // no save: everyone caught takes the damage — but the character and the target it just hit
          beginAoe({
            label,
            spec,
            anchor: defaultAnchor(spec, a.rangeFeet ?? 0, !a.rangeFeet),
            casterTokenId: self,
            rangeFeet: a.rangeFeet ?? 0,
            onConfirm: (ids) => {
              const hit = ids.filter((id) => id !== self && id !== tgt && typeOk(tokens.find((t) => t.id === id), a.onlyTypes));
              for (const id of hit) void damageRoll(`${label} → ${tokens.find((t) => t.id === id)?.label ?? ''}`, parts, id, { sheetId: sheet.id, tokenId: self });
              if (!hit.length) useStore.setState({ error: `${a.label}: không có ai khác trong vùng.` });
            },
          });
          break;
        }
        const save = a.save;
        const dc = resolveFeatureDc(save.dc, sheet);
        beginAoe({
          label,
          spec,
          anchor: defaultAnchor(spec, a.rangeFeet ?? 0, !a.rangeFeet),
          casterTokenId: self,
          rangeFeet: a.rangeFeet ?? 0,
          onConfirm: (ids, aoeId) =>
            ids.filter((id) => !(a.spareSelf && id === self) && typeOk(tokens.find((t) => t.id === id), a.onlyTypes)).forEach((id) =>
              send({
                t: 'spellSave',
                targetTokenId: id,
                ability: save.ability,
                dc,
                label,
                damageOnFail: parts.length ? parts : undefined,
                damageHalfOnSave: save.halfOnSave,
                aoeId,
                onlyTypes: a.onlyTypes,
                sourceSheetId: sheet.id,
                effectOnFail: effect(),
              }),
            ),
        });
        break;
      }
    }
  }

  return (
    <span className="feature-actions">
      {actions.map((a, i) => {
        const meta = [a.cost ? `tốn ${a.cost === 'action' ? 'action' : a.cost === 'bonus' ? 'bonus action' : 'reaction'}` : '', featureActionDice(a, sheet, classKey) ? featureActionDice(a, sheet, classKey) + ((a.unarmedType ? passiveUnarmedDie(sheet)?.type : undefined) ?? a.type ? ` ${(a.unarmedType ? passiveUnarmedDie(sheet)?.type : undefined) ?? a.type}` : '') : '', a.summon ? `AC ${resolveFeatureNumber(a.summon.ac, sheet, classKey)}, HP ${resolveFeatureNumber(a.summon.hp, sheet, classKey)}` : '', a.save ? `${a.save.ability.toUpperCase()} save DC ${resolveFeatureDc(a.save.dc, sheet)}` : ''].filter(Boolean).join(' · ');
        const text = info?.(a);
        // a button whose condition doesn't hold (rage, a counter, a form, a dance) is greyed out
        const blocked = featureActionBlocked(a, sheet, tokens.find((t) => t.id === sheet.tokenId)?.effects);
        return (
        <HoverPop key={i} content={text || meta || blocked ? (<>{blocked && <div className="hover-pop-meta">⛔ {blocked}</div>}{text && <div>{text}</div>}{meta && <div className="hover-pop-meta">{meta}</div>}</>) : null}>
        <button
          className="roll-btn sm"
          disabled={!!blocked}
          onClick={() => run(a)}
        >
          {a.kind === 'form' ? ((sheet.activeForm ?? '').toLowerCase() === (a.form ?? '').toLowerCase() ? '◉' : '○') : a.kind === 'surge' ? '⚡' : a.kind === 'poolHeal' ? '✚' : a.kind === 'attack' ? '⚔' : a.kind === 'aoe' ? '🔺' : a.kind === 'zone' ? '🌀' : a.kind === 'save' ? '🎯' : a.kind === 'heal' || a.kind === 'drain' ? '✚' : a.kind === 'tempHp' || a.kind === 'stealTempHp' ? '🛡' : a.kind === 'summon' ? '👼' : '✦'} {a.label}
        </button>
        </HoverPop>
        );
      })}
      {actions.some((a) => a.eyes === 'reload') && (
        <span className="muted" title="Đạn trong từng con mắt còn lại (mắt hồi sau short rest thì rỗng, phải Nạp đạn)">
          {' '}👁 {eyeAmmo(sheet).length ? eyeAmmo(sheet).map((n) => `${n}/${eyeShots(sheet)}`).join(' · ') : 'hết mắt'}
        </span>
      )}
    </span>
  );
}

/** Whether a token in an area counts for a type-limited effect: characters (no stat block) never do;
 *  monsters by their type line — a player's view has none, so the server makes the final call. */
function typeOk(t: { statblock?: { meta?: string } } | undefined, types: string[] | undefined): boolean {
  if (!types?.length) return true;
  return !!t?.statblock && creatureTypeMatches(t.statblock.meta, types);
}

/** Sheet changes a button makes besides its roll (or why it can't be used now). */
function resourcePatch(a: FeatureAction, sheet: CharacterSheet): Partial<CharacterSheet> | string {
  const out: Partial<CharacterSheet> = {};
  // pact eyes: sacrifice one, reload them, or fire one
  let cur = sheet;
  if (a.spendsEye && sheet.greatEyeArmed) {
    out.greatEyeArmed = 0; // the armed great eye goes instead of a pact eye
  } else if (a.spendsEye) {
    const r = sacrificeEye(cur);
    if (typeof r === 'string') return r;
    Object.assign(out, r);
    cur = { ...cur, ...r };
  }
  if (a.eyes === 'reload') {
    if (!eyeCount(cur)) return 'không còn con mắt nào';
    Object.assign(out, reloadEyes(cur));
  }
  if (a.eyes === 'fire' || a.eyes === 'reaction') {
    const r = fireEye(cur, a.eyes === 'reaction');
    if (typeof r === 'string') return r;
    Object.assign(out, r.patch);
  }
  if (a.focusCost) {
    const left = monkFocusMax(sheet) - (sheet.focusUsed ?? 0);
    if (left < a.focusCost) return `cần ${a.focusCost} Focus Points (còn ${left})`;
    out.focusUsed = (sheet.focusUsed ?? 0) + a.focusCost;
  }
  if (a.refillFocus) out.focusUsed = 0;
  if (a.restorePact) {
    const p = sheet.pactSlots;
    if (!p || p.used === 0) return 'ô Pact Magic đang đầy';
    out.pactSlots = { ...p, used: Math.max(0, p.used - Math.ceil(p.max / 2)) };
  }
  if (a.convert === 'slotToWildShape') {
    if (!(sheet.wildShapeUsed ?? 0)) return 'Wild Shape đang đầy';
    const slot = [...sheet.spellSlots].sort((x, y) => x.level - y.level).find((x) => x.used < x.max);
    if (!slot) return 'hết ô phép';
    out.spellSlots = sheet.spellSlots.map((x) => (x.level === slot.level ? { ...x, used: x.used + 1 } : x));
    out.wildShapeUsed = (sheet.wildShapeUsed ?? 0) - 1;
  }
  if (a.convert === 'wildShapeToSlot') {
    if ((sheet.wildShapeUsed ?? 0) >= wildShapeMax(sheet)) return 'hết lượt Wild Shape';
    const l1 = sheet.spellSlots.find((x) => x.level === 1);
    if (!l1 || l1.used === 0) return 'ô cấp 1 đang đầy';
    out.spellSlots = sheet.spellSlots.map((x) => (x.level === 1 ? { ...x, used: x.used - 1 } : x));
    out.wildShapeUsed = (sheet.wildShapeUsed ?? 0) + 1;
  }
  return out;
}
