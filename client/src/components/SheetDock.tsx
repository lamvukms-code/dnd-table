import { TopMenu } from './TopMenu.js';
import { Fragment, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ABILITIES,
  circletTempHp,
  HEALTH_TIER_VI,
  SKILLS,
  abilityMod,
  actionDamageParts,
  allActions,
  applyLongRest,
  applyShortRest,
  barbarianLevel,
  effectiveArmorClass,
  computeSpeed,
  computeOtherSpeeds,
  OTHER_SPEED_LABEL,
  hitDicePools,
  attackRangeOf,
  attackOutOfReach,
  attackMaxFeet,
  passiveRangeMultiplier,
  hasProp,
  weaponInfo,
  type AttackRange,
  d20Check,
  derivedClassFeatures,
  emptyCurrency,
  fmtMod,
  initiativeBonus,
  casterTypeForClass,
  casterTypeOf,
  CONDITION_VI,
  rescaleCantripSpell,
  CONDITIONS,
  derivedSubclassFeatures,
  splitOptionText,
  pickCount,
  type SubclassFeatureDef,
  SRD_FEATS_DRAFT,
  druidLevel,
  grappleDc,
  hasFeat,
  martialArtsDie,
  monkDc,
  pendingRollBonus,
  monkFocusMax,
  monkLevel,
  monkBonusUnarmedMax,
  isExperimentBarbarian,
  classDefaults,
  proficiencyByLevel,
  rageDamageBonus,
  rageMax,
  rogueLevel,
  saveBonus,
  MAX_LEVEL,
  sheetClasses,
  attacksPerAction,
  economyKindOf,
  effectSaveAdvantage,
  oldWaysClass,
  spellLimits,
  WOOD_WOSE,
  castingClassesOf,
  extraAttackClasses,
  multiclassIssues,
  skillBonus,
  sneakAttackDice,
  subclassUsesMax,
  syncAlwaysPrepared,
  applySpecies,
  derivedSpeciesFeatures,
  findSpecies,
  speciesUsesMax,
  syncSpeciesSpells,
  SPECIES_SPELL_ABILITIES,
  applyBackground,
  findBackground,
  warlockLevel,
  wildShapeMax,
  spellAttackBonus,
  spellcastingAbilityOf,
  spellSaveDc,
  totalLevelOf,
  type Ability,
  type ActionType,
  type CasterType,
  type CharacterSheet,
  type Participant,
  type SheetKind,
  type InventoryItem,
  type ClassEntry,
  type ConditionType,
  type DamagePart,
  type SheetAction,
  type Spell,
  type SpellSlots,
  type SpellRecast,
  type Token,
  canRecastNow,
  recastForm,
  recastOf,
  allWeapons,
  masterySlots,
  MASTERY_VI,
  weaponByKind,
  moonCheckMode,
  moonCheckBonus,
  moonRollPenalty,
  moonLight,
  moonInitiativeDisadvantage,
  lightAt,
  moonRules,
  effectSaveMods,
  usedThisTurn,
} from '@dnd-table/shared';
import { flashError, useStore } from '../store.js';
import { HoverPop } from './sheet/HoverPop.js';
import { TurnActions } from './sheet/TurnActions.js';
import { StatDiamond } from './InspectorParts.js';
import { nanoIdish } from '../util.js';
import { SUBCLASS_DEFS } from '../subclassData.js';
import { SPECIES_DEFS } from '../speciesData.js';
import { BACKGROUND_DEFS } from '../backgroundData.js';
import { FormulaHint } from './FormulaHint.js';
import { DamageTypeSelect, ExtraDamageEditor } from './DefensesEditor.js';
import { EquipmentTab } from './sheet/EquipmentTab.js';
import { ClassSetup } from './sheet/ClassSetup.js';
import { JaegerFeatures } from './sheet/JaegerFeatures.js';
import { CUSTOM_CLASS_NAMES, ENEMY_ONLY_CLASS_KEYS, PLAYER_CUSTOM_CLASS_NAMES } from '../campaignData.js';
import { mapViewCenterCell } from '../mapView.js';
import { useWideLayout } from '../useMediaQuery.js';
import { TargetPicker } from './sheet/TargetPicker.js';
import { ExhaustionStepper } from './Exhaustion.js';
import { FeatureActions } from './sheet/FeatureActions.js';
import { FeatureRiderBar } from './sheet/FeatureRiderBar.js';
import { AbilitiesTab, FeatsTab } from './sheet/ListTabs.js';
import { SpellAdder } from './sheet/SpellAdder.js';
import { FirearmControls } from './sheet/FirearmControls.js';
import { MadnessPanel } from './sheet/MadnessPanel.js';
import { SneakStealChips, StrikeChips } from './sheet/StrikeChips.js';
import { ArcaneRecoveryPanel, MetamagicBar, SorcererPanel, SpellbookBar, WildShapePanel, type ScribeMode } from './sheet/CasterFeatures.js';
import { openCharacterBuilder, openPlayGuide, useCharacterBuilder, usePlayGuide } from '../characterBuilder.js';
import { allowNoTarget, confirmAllyTarget } from '../attackGuard.js';
import { isPartySide, passiveFreeCast, poolFreeCast, counterFeatures, counterMax, countersOnRage } from '@dnd-table/shared';
import { auraSaveBonusFor, classLevelOf, combineRollModes, conditionRollMode, edgeFeet, tokenConditions, passiveCheckFloor, passiveHas, passiveSaveAdvantage, passiveSkillNotes, jumpDistances, tokenSpan } from '@dnd-table/shared';
import { canCastAsRitual, isSpellbookSpell, scribeSpell, sorcererLevel, spellbookCounts, wizardLevel } from '@dnd-table/shared';
import { d20MenuHandler, openContextMenu } from '../contextMenu.js';
import { openTokenArt } from './TokenArtPicker.js';
import { afterShots, canFire, coverDexSaveBonus, exhaustionPenalty, expendJaegerMomentum, attackKindOf, featFeatureDefs, featureAttackMod, jaegerLevel } from '@dnd-table/shared';

const ABILITY_LABEL: Record<Ability, string> = {
  str: 'STR',
  dex: 'DEX',
  con: 'CON',
  int: 'INT',
  wis: 'WIS',
  cha: 'CHA',
};
const ACTION_LABEL: Record<ActionType, string> = {
  action: 'Action',
  bonus: 'Bonus',
  reaction: 'Reaction',
  free: 'Free',
  other: 'Khác',
  legendary: 'Legendary',
  lair: 'Lair',
};

export const SKILL_LABEL_VI: Record<string, string> = {
  acrobatics: 'Nhào lộn',
  'animal-handling': 'Thuần thú',
  arcana: 'Huyền bí',
  athletics: 'Điền kinh',
  deception: 'Lừa dối',
  history: 'Lịch sử',
  insight: 'Thấu hiểu',
  intimidation: 'Đe dọa',
  investigation: 'Điều tra',
  medicine: 'Y thuật',
  nature: 'Tự nhiên',
  perception: 'Quan sát',
  performance: 'Trình diễn',
  persuasion: 'Thuyết phục',
  religion: 'Tôn giáo',
  'sleight-of-hand': 'Tay nghề',
  stealth: 'Ẩn nấp',
  survival: 'Sinh tồn',
};

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

export function RollModeToggle({
  mode,
  onChange,
}: {
  mode: RollMode;
  onChange: (m: RollMode) => void;
}) {
  return (
    <div className="roll-mode">
      {(
        [
          ['disadvantage', 'Bất lợi'],
          ['normal', 'Thường'],
          ['advantage', 'Lợi thế'],
        ] as [RollMode, string][]
      ).map(([m, label]) => (
        <button key={m} className={mode === m ? 'on' : ''} onClick={() => onChange(m)}>
          {label}
        </button>
      ))}
    </div>
  );
}

const NO_PEOPLE: Participant[] = [];
const KIND_LABEL: Record<SheetKind, string> = { pc: 'Nhân vật người chơi', companion: 'Đồng hành', npc: 'NPC' };

/** The DM's sheet list in groups: each player's characters, then the DM's own, companions, NPCs — filtered by a search. */
function sheetGroups(list: CharacterSheet[], people: Participant[], meId: string, isDm: boolean, query: string): { label: string; sheets: CharacterSheet[] }[] {
  const q = query.trim().toLowerCase();
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? 'người chơi cũ';
  const hit = (s: CharacterSheet) =>
    !q || s.name.toLowerCase().includes(q) || nameOf(s.ownerId).toLowerCase().includes(q) || (s.className ?? '').toLowerCase().includes(q);
  const shown = list.filter(hit);
  if (!isDm) return [{ label: '', sheets: shown }];
  const groups = new Map<string, CharacterSheet[]>();
  const add = (label: string, s: CharacterSheet) => groups.set(label, [...(groups.get(label) ?? []), s]);
  for (const s of shown) {
    const kind = s.kind ?? 'pc';
    if (kind === 'companion') add('🤝 Đồng hành', s);
    else if (kind === 'npc') add('🎭 NPC', s);
    else if (s.ownerId === meId) add('🛠 Của DM', s);
    else add(`🧑 ${nameOf(s.ownerId)}`, s);
  }
  const order = (label: string) => (label.startsWith('🧑') ? 0 : label.startsWith('🛠') ? 1 : label.startsWith('🤝') ? 2 : 3);
  return [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0])).map(([label, sheets]) => ({ label, sheets }));
}

/** DM-only strip under the sheet header: who owns it, what kind it is, whether players can see it. */
function SheetDmBar({ sheet, participants }: { sheet: CharacterSheet; participants: Participant[] }) {
  const send = useStore((s) => s.send);
  const meta = (patch: { ownerId?: string; kind?: SheetKind; hiddenFromPlayers?: boolean }) => send({ t: 'setSheetMeta', id: sheet.id, ...patch });
  const owner = participants.find((p) => p.id === sheet.ownerId);
  return (
    <div className="sd-dm-bar" title="Chỉ DM thấy hàng này">
      <label>
        Chủ
        <select value={sheet.ownerId} onChange={(e) => meta({ ownerId: e.target.value })}>
          {!owner && <option value={sheet.ownerId}>(người chơi đã rời)</option>}
          {participants.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.role === 'dm' ? ' (DM)' : ''}
              {p.connected ? '' : ' · offline'}
            </option>
          ))}
        </select>
      </label>
      <label>
        Loại
        <select value={sheet.kind ?? 'pc'} onChange={(e) => meta({ kind: e.target.value as SheetKind })}>
          {(Object.keys(KIND_LABEL) as SheetKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <button
        className={`sd-dm-eye ${sheet.hiddenFromPlayers ? 'on' : ''}`}
        title={sheet.hiddenFromPlayers ? 'Đang ẩn với người chơi (kể cả tên, thẻ stream) — bấm để công khai' : 'Người chơi đang thấy tên sheet này — bấm để ẩn'}
        onClick={() => meta({ hiddenFromPlayers: !sheet.hiddenFromPlayers })}
      >
        {sheet.hiddenFromPlayers ? '🔒 Đang ẩn' : '👁 Công khai'}
      </button>
    </div>
  );
}

export function blankSheet(ownerId: string): CharacterSheet {
  return {
    id: nanoIdish(),
    ownerId,
    name: 'Nhân vật mới',
    className: '',
    level: 1,
    proficiencyBonus: 2,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saveProficiencies: [],
    skillProficiencies: [],
    skillExpertise: [],
    maxHp: 10,
    currentHp: 10,
    tempHp: 0,
    armorClass: 10,
    acOverride: null,
    speed: 30,
    initiativeMisc: 0,
    actions: [],
    damageRiders: [],
    resources: [],
    spellSlots: [],
    spells: [],
    feats: [],
    features: [],
    inventory: [],
    currency: emptyCurrency(),
    notes: '',
  };
}

type SubTab = 'basic' | 'skills' | 'equipment' | 'spells' | 'feats' | 'abilities';

const DOCK_H_KEY = 'dnd-table.dockHeight';
const DOCK_W_KEY = 'dnd-table.dockWidth';

const PLAY_KEY = 'dnd.sheetPlay';

/** Small round face for a sheet: its token art, else its initials on the token colour. */
function SheetFace({ sheet, token }: { sheet: CharacterSheet | null; token?: Token }) {
  if (!sheet) return <span className="sd-face empty">?</span>;
  // the linked token, else the look remembered from the last one (it was deleted / is on another map)
  const img = token ? token.imageUrl : sheet.tokenLook?.imageUrl;
  return img ? (
    <span className="sd-face" style={{ backgroundImage: `url(${img})` }} />
  ) : (
    <span className="sd-face" style={{ background: token?.color ?? sheet.tokenLook?.color ?? '#7a5a3a' }}>
      {sheet.name.slice(0, 2)}
    </span>
  );
}

/** `hidden`: kept mounted while closed (open sheet, tab and scroll stay put for the next open). */
function SheetDockImpl({ onClose, hidden }: { onClose?: () => void; hidden?: boolean }) {
  const sheets = useStore((s) => s.room?.sheets)!;
  const send = useStore((s) => s.send);
  const isDm = useStore((s) => s.isDm());
  const meId = useStore((s) => s.participantId)!;

  const mine = sheets.filter((s) => s.ownerId === meId || isDm);
  const [openId, setOpenId] = useState<string | null>(mine[0]?.id ?? null);
  const [sub, setSub] = useState<SubTab>('basic');
  // the DM's owner / kind / visibility row: folded away (⋯ menu) unless the DM opened it
  const [dmBarOpen, setDmBarOpen] = useState(() => localStorage.getItem('sheet-dm-bar') === '1');
  const toggleDmBar = () =>
    setDmBarOpen((v) => {
      localStorage.setItem('sheet-dm-bar', v ? '0' : '1');
      return !v;
    });
  const sheet = sheets.find((s) => s.id === openId) ?? mine[0] ?? null;
  const combatReq = useStore((s) => s.openCombatReq);
  useEffect(() => {
    if (!combatReq) return;
    setOpenId(combatReq.sheetId);
    setSub('basic');
    // the target row and the attacks sit below the fold; wait for the tab (and a just-opened dock) to lay out
    const t = window.setTimeout(() => document.querySelector('.sd-body .tpick')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150);
    return () => window.clearTimeout(t);
  }, [combatReq]);
  // Play mode (default): the sheet reads like a card — set-up fields turn into plain text, hints
  // and editor-only controls hide. "✏ Sửa" brings every field back. Remembered per viewer.
  const [play, setPlay] = useState(() => {
    try {
      return localStorage.getItem(PLAY_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const togglePlay = () =>
    setPlay((v) => {
      try {
        localStorage.setItem(PLAY_KEY, v ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !v;
    });
  const [pickOpen, setPickOpen] = useState(false);
  const tokens = useStore((s) => s.room?.tokens);
  const avatarOf = (s: CharacterSheet) => tokens?.find((t) => t.id === s.tokenId);
  const pdfRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const hasBuilder = useCharacterBuilder();
  const hasGuide = usePlayGuide();
  const participants = useStore((s) => s.room?.participants ?? NO_PEOPLE);
  const [query, setQuery] = useState('');

  /** Save one sheet as a .json file (a backup, or to move it to another table). */
  function exportJson(s: CharacterSheet) {
    const blob = new Blob([JSON.stringify(s, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${s.name.replace(/[\\/:*?"<>|]+/g, '_') || 'sheet'}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** Load a sheet from a .json file as a new sheet. The DM's imports start hidden from players (an NPC /
   *  companion prepared ahead); the DM reveals it from the sheet's DM bar. */
  async function importJson(file: File) {
    try {
      const raw = JSON.parse(await file.text()) as Partial<CharacterSheet>;
      if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || !raw.abilities) throw new Error('File không phải sheet nhân vật (thiếu tên / chỉ số)');
      const base = blankSheet(meId);
      const sheet: CharacterSheet = {
        ...base,
        ...raw,
        id: base.id,
        ownerId: meId,
        tokenId: undefined,
        redacted: undefined,
        hiddenFromPlayers: isDm ? true : undefined,
        kind: isDm ? raw.kind : undefined,
      } as CharacterSheet;
      send({ t: 'upsertSheet', sheet });
      setOpenId(sheet.id);
      setImportNote(`✅ Đã nhập "${sheet.name}" từ JSON${isDm ? ' — đang ẩn với người chơi (bấm 🔒 ở hàng DM để công khai)' : ''}`);
    } catch (e) {
      setImportNote('❌ ' + (e as Error).message);
    }
  }

  /** Read a filled-in character-sheet PDF in the browser and create the sheet from it. */
  async function importPdf(file: File) {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setImportNote('❌ Chỉ nhận file .pdf');
      return;
    }
    setImportNote('Đang đọc PDF…');
    try {
      const { importPdfSheet } = await import('../pdfSheet.js');
      const res = await importPdfSheet(file, meId, nanoIdish);
      send({ t: 'upsertSheet', sheet: res.sheet });
      setOpenId(res.sheet.id);
      setImportNote('✅ Đã nhập từ PDF\n' + res.report.join('\n'));
    } catch (e) {
      setImportNote('❌ ' + (e as Error).message);
    }
  }

  // Wide screens (≥1000px, incl. iPad landscape): the sheet floats as a right-hand panel with its own width;
  // narrower (iPad portrait): it floats along the bottom of the map with its own height. Each size is remembered.
  // 260px is the shortest height that still fits the ability strip + AC/HP row without
  // clipping CHA (the last ability cell) — see the "CHA bị AC/HP đè" bug: a saved dock
  // height below this, from an older/narrower layout, silently clips the last ability cell.
  const wide = useWideLayout();
  const MIN_DOCK_H = 260;
  const MIN_DOCK_W = 340;
  const [height, setHeight] = useState(() => {
    const v = Number(localStorage.getItem(DOCK_H_KEY));
    return v >= MIN_DOCK_H && v <= 900 ? v : Math.max(MIN_DOCK_H, Math.round(window.innerHeight * 0.27));
  });
  const [width, setWidth] = useState(() => {
    const v = Number(localStorage.getItem(DOCK_W_KEY));
    return v >= MIN_DOCK_W && v <= 900 ? v : 400;
  });
  // The dock floats over the map (Owlbear-style panel). Publish how much of the map it covers so
  // the zoom bar, token inspector, roll toasts and lookup panel can sit beside it.
  useEffect(() => {
    const root = document.documentElement.style;
    if (hidden) return;
    root.setProperty('--sheet-right', wide ? `${width + 16}px` : '0px');
    root.setProperty('--sheet-bottom', wide ? '0px' : `${height + 16}px`);
    return () => {
      root.removeProperty('--sheet-right');
      root.removeProperty('--sheet-bottom');
    };
  }, [wide, width, height, hidden]);
  const drag = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = wide ? width : height;
    let last = start;
    const move = (ev: PointerEvent) => {
      if (wide) {
        // Leave the map at least ~45% of the window.
        last = Math.max(MIN_DOCK_W, Math.min(Math.round(window.innerWidth * 0.55), start + (startX - ev.clientX)));
        setWidth(last);
      } else {
        last = Math.max(MIN_DOCK_H, Math.min(window.innerHeight - 140, start + (startY - ev.clientY)));
        setHeight(last);
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try {
        localStorage.setItem(wide ? DOCK_W_KEY : DOCK_H_KEY, String(Math.round(last)));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div
      className={`${wide ? 'sheet-dock side' : 'sheet-dock'}${play ? ' play' : ''}`}
      style={{ ...(wide ? { width } : { height }), ...(hidden ? { display: 'none' } : {}) }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files?.[0];
        if (file) {
          e.preventDefault();
          void importPdf(file);
        }
      }}
    >
      <div className="sd-resize" onPointerDown={drag} title="Kéo để đổi cỡ" />
      {importNote && (
        <div className="sd-import-note" onClick={() => setImportNote(null)} title="Bấm để ẩn">
          {importNote}
        </div>
      )}
      <div className="sd-tabs">
        <div className="sd-chars">
          <div className="sd-picker">
            <button
              className="sd-current"
              title={mine.length > 1 ? 'Đổi nhân vật' : undefined}
              onClick={() => mine.length > 1 && setPickOpen((v) => !v)}
            >
              <SheetFace sheet={sheet} token={sheet ? avatarOf(sheet) : undefined} />
              <span className="sd-current-name">{sheet?.name ?? 'Chưa có nhân vật'}</span>
              {mine.length > 1 && <span className="sd-caret">▾</span>}
            </button>
            {pickOpen && (
              <div className="sd-pick-list" onPointerLeave={() => setPickOpen(false)}>
                {mine.length > 6 && (
                  <input
                    className="sd-pick-search"
                    autoFocus
                    placeholder="Tìm nhân vật / người chơi…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                )}
                {sheetGroups(mine, participants, meId, isDm, query).map((g) => (
                  <Fragment key={g.label || 'all'}>
                    {g.label && <div className="sd-pick-group">{g.label}</div>}
                    {g.sheets.map((s) => (
                      <button
                        key={s.id}
                        className={s.id === (sheet?.id ?? '') ? 'on' : ''}
                        onClick={() => {
                          setOpenId(s.id);
                          setPickOpen(false);
                          setQuery('');
                        }}
                      >
                        <SheetFace sheet={s} token={avatarOf(s)} />
                        <span>
                          {s.name}
                          {s.hiddenFromPlayers ? <em className="sd-hidden-tag" title="Đang ẩn với người chơi"> 🔒</em> : null}
                        </span>
                        <small>{/\d/.test(s.className ?? '') ? s.className : `${s.className} ${s.level}`}</small>
                      </button>
                    ))}
                  </Fragment>
                ))}
              </div>
            )}
          </div>
          {sheet && (
            <button
              className={`sd-mode ${play ? '' : 'on'}`}
              title={play ? 'Đang ở chế độ Chơi — bấm để sửa sheet (hiện mọi ô nhập)' : 'Đang sửa — bấm để về chế độ Chơi gọn gàng'}
              onClick={togglePlay}
            >
              {play ? '✏ Sửa' : '✔ Xong'}
            </button>
          )}
          <TopMenu
            label="⋯"
            caret={false}
            title="Thêm / nhập / xóa nhân vật"
            items={[
              ...(sheet && isDm
                ? [{ label: `${dmBarOpen ? '▴ Ẩn' : '▾ Hiện'} hàng Chủ · Loại · Công khai`, title: 'Hàng chỉ DM thấy: đổi người sở hữu, loại sheet, ẩn / công khai với người chơi', onClick: toggleDmBar }]
                : []),
              {
                label: '+ Nhân vật trống',
                onClick: () => {
                  const s = blankSheet(meId);
                  send({ t: 'upsertSheet', sheet: s });
                  setOpenId(s.id);
                  setPlay(false);
                },
              },
              { label: '📄 Nhập từ PDF', title: 'Nhập phiếu nhân vật từ file PDF (hoặc kéo thả PDF vào đây)', onClick: () => pdfRef.current?.click() },
              {
                label: '⬆ Nhập sheet JSON',
                title: isDm ? 'Nạp một sheet đã lưu (.json) — sheet DM nạp vào sẽ ẩn với người chơi cho tới khi công khai' : 'Nạp một sheet đã lưu (.json)',
                onClick: () => jsonRef.current?.click(),
              },
              ...(sheet ? [{ label: '⬇ Xuất sheet JSON', title: 'Lưu sheet này ra file .json (sao lưu / chuyển bàn)', onClick: () => exportJson(sheet) }] : []),
              ...(hasBuilder
                ? [{ label: '🧙 Trang tạo nhân vật', title: 'Mở trang tạo nhân vật (tab mới), xuất PDF rồi nhập lại vào đây', onClick: openCharacterBuilder }]
                : []),
              ...(hasGuide ? [{ label: '📖 Hướng dẫn chơi', title: 'Cách dùng sheet và từng subclass (tab mới)', onClick: openPlayGuide }] : []),
              ...(sheet
                ? [
                    {
                      label: `🗑 Xóa "${sheet.name}"`,
                      title: 'Xóa nhân vật này khỏi bàn chơi',
                      onClick: () => {
                        if (!window.confirm(`Xóa nhân vật "${sheet.name}"? Không hoàn tác được.`)) return;
                        send({ t: 'removeSheet', id: sheet.id });
                        setOpenId(null);
                      },
                    },
                  ]
                : []),
            ]}
          />
          {onClose && (
            <button className="sd-close" title="Ẩn character sheet (mở lại bằng nút 📜 Sheet trên thanh trên cùng)" onClick={onClose}>
              ✕
            </button>
          )}
          <input
            ref={jsonRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importJson(file);
            }}
          />
          <input
            ref={pdfRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importPdf(file);
            }}
          />
        </div>
        {sheet && isDm && dmBarOpen && <SheetDmBar sheet={sheet} participants={participants} />}
        {sheet && isDm && !dmBarOpen && sheet.hiddenFromPlayers && (
          <button className="sd-hidden-badge" title="Sheet đang ẩn với người chơi — bấm để mở hàng Chủ · Loại · Công khai" onClick={toggleDmBar}>
            🔒 Đang ẩn với người chơi
          </button>
        )}
        {sheet && (
          <div className="sd-subtabs">
            {(
              [
                ['basic', '⚔', 'Chiến đấu'],
                ['skills', '🎯', 'Kỹ năng'],
                ['equipment', '🎒', 'Trang bị'],
                ['spells', '✨', 'Phép'],
                ['feats', '📜', 'Đặc điểm'],
                ['abilities', '⭐', 'Năng lực'],
              ] as [SubTab, string, string][]
            ).map(([key, icon, label]) => (
              <button key={key} className={sub === key ? 'on' : ''} title={label} onClick={() => setSub(key)}>
                <span className="sdt-icon">{icon}</span>
                <span className="sdt-label">{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="sd-body">
        {!sheet ? (
          <div className="empty">
            <p>Chưa có nhân vật. Bấm “⋯” ở trên để tạo sheet trống hoặc nhập từ PDF; bấm ✕ để ẩn ô này.</p>
            {hasBuilder && (
              <button className="primary" onClick={openCharacterBuilder}>
                🧙 Mở trang tạo nhân vật
              </button>
            )}
          </div>
        ) : (
          <SheetEditor key={sheet.id} sheet={sheet} sub={sub} />
        )}
      </div>
    </div>
  );
}

function SheetEditor({ sheet, sub }: { sheet: CharacterSheet; sub: SubTab }) {
  const send = useStore((s) => s.send);
  const [draft, setDraft] = useState<CharacterSheet>(sheet);
  // The server copy the draft was last synced from — sent with each edit so the server only applies the
  // fields this player actually changed (no stale draft undoing damage or a disarmed rider).
  const base = useRef<CharacterSheet>(sheet);

  useEffect(() => {
    // Only hold back server updates while the player is actually typing in a field. Focus sitting on a
    // button (the last thing they clicked) must NOT freeze the draft: server-side changes such as a
    // level-up or a rider the server disarmed on a hit would otherwise stay invisible and then be overwritten by
    // the next edit, which commits the whole stale draft.
    const active = document.activeElement as HTMLElement | null;
    const typing =
      !!active &&
      !!active.closest('.sheet-dock') &&
      ((active.tagName === 'INPUT' &&
        !['checkbox', 'radio', 'button', 'range', 'color', 'file'].includes((active as HTMLInputElement).type)) ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable);
    if (!typing) {
      setDraft(sheet);
      base.current = sheet;
    }
  }, [sheet]);

  function commit(next: CharacterSheet) {
    setDraft(next);
    send({ t: 'upsertSheet', sheet: next, base: base.current });
    base.current = next;
  }
  const ctx: EditorCtx = { draft, commit };

  const meId = useStore((st) => st.participantId);
  const dmHere = useStore((st) => st.isDm());
  // always-prepared spells (Divine Smite, oath / domain spells) follow the class levels by themselves
  useEffect(() => {
    if (sheet.ownerId !== meId && !dmHere) return;
    const next = syncAlwaysPrepared(draft, SUBCLASS_DEFS, nanoIdish);
    if (next !== draft) commit(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.level, draft.classes, draft.className, draft.subclass, draft.spells]);
  const round = useStore((st) => st.room?.levelUp);
  const pending = useStore((st) => st.levelUpPending);
  const claimLevelUp = useStore((st) => st.claimLevelUp);
  const [classIdx, setClassIdx] = useState(0);
  const lvlClasses = sheetClasses(draft);
  const canLevelUp =
    !!round &&
    sheet.ownerId === meId &&
    !round.claimed.includes(sheet.id) &&
    !pending.includes(`${round.id}:${sheet.id}`) &&
    totalLevelOf(draft) < MAX_LEVEL;

  return (
    <div className="sheet-editor">
      {canLevelUp && (
        <div className="levelup-banner">
          <button className="levelup-btn" onClick={() => void claimLevelUp(sheet.id, Math.min(classIdx, lvlClasses.length - 1))}>
            ⬆ LÊN CẤP {totalLevelOf(draft)} → {totalLevelOf(draft) + 1}
          </button>
          {lvlClasses.length > 1 && (
            <select className="play-keep" value={classIdx} onChange={(e) => setClassIdx(Number(e.target.value))} title="Chọn class sẽ tăng cấp">
              {lvlClasses.map((c, i) => (
                <option key={i} value={i}>
                  {c.name || '?'} {c.level}
                </option>
              ))}
            </select>
          )}
          <span className="hint">
            DM đã mở thăng cấp — tự roll Hit Die + CON để tăng máu (ra 1 thì roll lại, lấy kết quả sau).
          </span>
        </div>
      )}
      {sub === 'basic' && <BasicTab {...ctx} />}
      {sub === 'skills' && <SkillsTab {...ctx} />}
      {sub === 'equipment' && <EquipmentTab {...ctx} />}
      {sub === 'spells' && <SpellsTab {...ctx} />}
      {sub === 'feats' && <FeatsTab {...ctx} />}
      {sub === 'abilities' && <AbilitiesTab {...ctx} />}
    </div>
  );
}

/** Shown while the character is at 0 HP: the server rolls the death saves at the start of each
 *  turn; the tally can be nudged by hand (Spare the Dying, a Medicine check, DM rulings). */
function DeathSaveBanner({ draft, commit }: EditorCtx) {
  const ds = draft.deathSaves ?? { success: 0, fail: 0 };
  const set = (patch: Partial<typeof ds>) => commit({ ...draft, deathSaves: { ...ds, ...patch } });
  const pips = (n: number, key: 'success' | 'fail', mark: string) =>
    [0, 1, 2].map((i) => (
      <button
        key={i}
        className={`ds-pip ${key} ${i < n ? 'on' : ''}`}
        title="Bấm để chỉnh tay"
        onClick={() => {
          const v = i < n ? i : i + 1;
          set(key === 'fail' ? { fail: v, dead: v >= 3 || undefined } : { success: v, stable: v >= 3 || undefined });
        }}
      >
        {i < n ? mark : '○'}
      </button>
    ));
  return (
    <div className={`death-banner ${ds.dead ? 'dead' : ds.stable ? 'stable' : ''}`}>
      <strong>{ds.dead ? '☠ Đã chết' : ds.stable ? '😮‍💨 Ổn định (0 HP)' : '☠ Đang hấp hối'}</strong>
      <span className="ds-row">Thành công {pips(ds.success, 'success', '✓')}</span>
      <span className="ds-row">Thất bại {pips(ds.fail, 'fail', '✗')}</span>
      {!ds.dead && !ds.stable && (
        <button className="link" title="Spare the Dying, Medicine DC 10 của đồng đội…" onClick={() => set({ stable: true })}>
          Ổn định
        </button>
      )}
      <span className="hint">Tự tung death save đầu mỗi lượt · hồi máu bất kỳ là tỉnh lại</span>
    </div>
  );
}

export interface EditorCtx {
  draft: CharacterSheet;
  commit: (next: CharacterSheet) => void;
}

/* ------------------------------------------------------------------ Basic */

function TokenAvatar({
  token,
  active,
  sheetId,
  onPick,
  onMenu,
}: {
  token: { label: string; color: string; imageUrl?: string; currentHp?: number; maxHp?: number } | null;
  active: boolean;
  sheetId: string;
  onPick: () => void;
  onMenu: (e: React.MouseEvent) => void;
}) {
  const hint = 'Bấm: chọn ảnh từ kho token · Kéo ra bản đồ: đặt token · Chuột phải / giữ tay: đổi tên, gán token';
  const handlers = {
    onClick: onPick,
    onContextMenu: onMenu,
    // a held finger opens the menu instead of starting a drag
    draggable: window.matchMedia('(pointer: fine)').matches,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData('text/sheet-id', sheetId);
      e.dataTransfer.effectAllowed = 'copy';
    },
  };
  if (!token) {
    return (
      <button type="button" className="bt-avatar empty" title={hint} aria-label="Chọn ảnh token" {...handlers}>
        🖼
      </button>
    );
  }
  const hpPct =
    typeof token.currentHp === 'number' && typeof token.maxHp === 'number' && token.maxHp > 0
      ? Math.max(0, Math.min(100, (token.currentHp / token.maxHp) * 100))
      : null;
  return (
    <button
      type="button"
      aria-label="Đổi ảnh token"
      {...handlers}
      className={`bt-avatar ${active ? 'active' : ''}`}
      style={
        token.imageUrl
          ? { background: `center / cover url(${token.imageUrl})` } // inline: the theme's button background would reset the size
          : { background: token.color }
      }
      title={`${token.label} — ${hint}`}
    >
      {!token.imageUrl && <span>{token.label.slice(0, 2)}</span>}
      {hpPct !== null && (
        <div className="bt-avatar-hp">
          <div style={{ width: `${hpPct}%` }} />
        </div>
      )}
    </button>
  );
}

function BasicTab({ draft, commit }: EditorCtx) {
  const send = useStore((s) => s.send);
  const rollDice = useStore((s) => s.rollDice);
  const attackRoll = useStore((s) => s.attackRoll);
  const damageRoll = useStore((s) => s.damageRoll);
  const rollInitiativeForMe = useStore((s) => s.rollInitiativeForMe);
  const spendEconomy = useStore((s) => s.spendEconomy);
  const removeEffect = useStore((s) => s.removeEffect);
  const grapple = useStore((s) => s.grapple);
  const tokens = useStore((s) => s.room?.tokens ?? []);
  const allSheets = useStore((s) => s.room?.sheets ?? []);
  const initiative = useStore((s) => s.room?.initiative);
  const linkableTokens = tokens.filter(
    (t) =>
      !t.statblock &&
      (t.id === draft.tokenId || !allSheets.some((s) => s.id !== draft.id && s.tokenId === t.id)),
  );
  const linkedToken = tokens.find((t) => t.id === draft.tokenId) ?? null;
  const isDmHere = useStore((s) => s.isDm());
  /** Why this attack row can't reach the current target (null = it can / nothing to measure). */
  const reachBlock = (a: SheetAction): string | null => {
    const text = a.range ?? a.description;
    if (typeof a.attackBonus !== 'number' || (!text && !a.reachFeet)) return null;
    return attackOutOfReach(
      { attackRange: attackRangeOf(a), attackKind: attackKindOf(a), rangeText: text, reachFeet: a.reachFeet, rangeMult: passiveRangeMultiplier(draft) },
      linkedToken ?? undefined,
      tokens.find((t) => t.id === targetId),
    );
  };
  /** The farthest any attack row reaches (feet), to dim target cards nothing can reach. */
  const reachOf = (a: SheetAction): number | null => {
    if (typeof a.attackBonus !== 'number') return null;
    return attackMaxFeet({ attackRange: attackRangeOf(a), attackKind: attackKindOf(a), rangeText: a.range ?? a.description, reachFeet: a.reachFeet, rangeMult: passiveRangeMultiplier(draft) });
  };
  /** Players may switch melee / thrown only on a Thrown weapon; the DM can retag anything. */
  const rangeSwitchable = (a: SheetAction): boolean => {
    if (isDmHere) return true;
    if (!a.id.startsWith('weapon:')) return false;
    const it = draft.inventory.find((x) => x.id === a.id.slice('weapon:'.length));
    return !!it && hasProp(weaponInfo(it), 'thrown');
  };
  const activeEntry = initiative?.entries.find((e) => e.isActive) ?? null;
  const myTurn = Boolean(
    initiative?.running &&
      activeEntry &&
      ((draft.tokenId && activeEntry.tokenId === draft.tokenId) ||
        activeEntry.name === draft.name),
  );
  // 2024 RAW: a plain grapple attempt (no feat) spends one of your attacks like any other attack
  // roll, and deals no damage. Grappler feat: "Punch and Grab" — hitting with an Unarmed Strike
  // lets you deal damage AND grapple on that same swing, once per turn (separate combo button).
  const hasGrappler = hasFeat(draft, 'Grappler');
  const grapplerComboUsed = Boolean(initiative?.running && linkedToken?.turnUsed?.grapplerComboUsed);
  function markGrapplerComboUsed() {
    if (!linkedToken || !initiative?.running) return;
    send({ t: 'setTurnUsed', tokenId: linkedToken.id, patch: { grapplerComboUsed: true } });
  }
  // No target until the player picks one — defaulting to their own token made attacks/spells land
  // on themselves (Vũ 06/12). Self-only buttons (Lay On Hands on self, buffs) aim at the own token.
  const [targetId, setTargetId] = useState('');
  // picking a token on the map makes it the target (not this character's own token)
  const picked = useStore((s) => s.pickedTokenId);
  useEffect(() => {
    if (picked && picked !== draft.tokenId) setTargetId(picked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);
  const [showRolls, setShowRolls] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const multiClass = (draft.classes?.length ?? 0) > 0;
  const [rollMode, setRollMode] = useState<RollMode>('normal');
  const targetToken = tokens.find((t) => t.id === targetId);
  const targetName = targetToken?.label ?? '';

  // Bug: attacking a target token that was removed/replaced from the map (e.g. the DM re-dragged
  // a fresh copy from the Bestiary) sent `attack` with a dangling targetTokenId. The server
  // rightly rejected it ("Target token not found") before ever rolling — but the Action/Bonus had
  // already been marked spent client-side by `onSpend`, which fires before the roll. Net effect:
  // no attack roll, no damage roll, action gone. Clearing the stale selection here means the
  // dropdown falls back to "— không —" and the target-less "đánh" button (no server round trip
  // to a token id) before the player can ever click into that state.
  useEffect(() => {
    if (targetId && !tokens.some((t) => t.id === targetId)) setTargetId('');
  }, [targetId, tokens]);

  function toggleSaveProf(ab: Ability, on: boolean) {
    commit({
      ...draft,
      saveProficiencies: on
        ? [...draft.saveProficiencies, ab]
        : draft.saveProficiencies.filter((x) => x !== ab),
    });
  }

  const ac = effectiveArmorClass(draft, linkedToken?.effects);
  const speedInfo = computeSpeed(draft);
  const actions = allActions(draft, linkedToken?.effects);
  const maxReach = (() => {
    const r = actions.map(reachOf).filter((x): x is number => x !== null);
    return r.length ? Math.max(...r) : null;
  })();
  const roll = (label: string, mod: number, kind: 'check' | 'save' | 'other' = 'other', ab?: Ability, modeOver?: RollMode) => {
    const rollMode_ = modeOver ?? rollMode;
    // Oaken Resolve (Wood Wose): Advantage on STR / CON saves — cancels a Disadvantage
    // …and a feature's save advantage (Danger Sense: DEX), not while Incapacitated
    const featAdv = kind === 'save' && ab && !tokenIncapacitated(linkedToken) ? passiveSaveAdvantage(draft, ab) : null;
    const baseMode: RollMode =
      kind === 'save' && ab && (effectSaveAdvantage(linkedToken?.effects, ab) || featAdv) ? (rollMode_ === 'disadvantage' ? 'normal' : 'advantage') : rollMode_;
    // conditions on the character: Poisoned / Frightened checks, Restrained DEX saves (disadvantage), Stunned & co. STR/DEX saves (fail)
    const cond = kind === 'other' ? null : conditionRollMode(tokenConditions(linkedToken ?? undefined), kind, ab);
    const fxSave = kind === 'save' && ab ? effectSaveMods(linkedToken?.effects, ab) : { amount: 0, disadvantage: false };
    const effMode: RollMode = combineRollModes(cond ? combineRollModes(baseMode, cond.mode) : baseMode, fxSave.disadvantage ? 'disadvantage' : 'normal');
    const condTag = cond?.autoFail ? ` · TỰ TRƯỢT (${cond.autoFail})` : cond?.reasons.length ? ` · ${cond.reasons.join(', ')}` : '';
    // Indomitable Might: a STR check / save total below the STR score uses the score
    const floor = ab && kind !== 'other' ? passiveCheckFloor(draft, ab, { save: kind === 'save' }) : undefined;
    // Jack of All Trades: a plain ability check has no proficiency — half of it
    const jack = kind === 'check' && passiveHas(draft, 'jackOfAllTrades') ? Math.floor(draft.proficiencyBonus / 2) : 0;
    // Aura of Protection (any paladin's aura reaching this character)
    const aura =
      kind === 'save' && linkedToken
        ? auraSaveBonusFor(
            linkedToken,
            allSheets.flatMap((s) => {
              const t = tokens.find((x) => x.id === s.tokenId);
              return t ? [{ sheet: s, token: t }] : [];
            }),
            (a, b) => edgeFeet(a, tokenSpan(a), b, tokenSpan(b)),
            (a, b) => playerSideToken(a, allSheets) === playerSideToken(b, allSheets),
          )
        : null;
    // plain ability checks don't go through skillBonus/saveBonus, so add Exhaustion here
    let notation = d20Check(mod + jack + (aura?.bonus ?? 0) + fxSave.amount + (kind === 'check' ? exhaustionPenalty(draft.exhaustion) : 0), effMode);
    // the moon: a die off saves (bane while standing in moonlight)
    const moonRoom = useStore.getState().room;
    const bane = kind === 'save' && moonRoom ? moonRollPenalty(linkedToken?.effects, moonLight(moonRoom.moon?.key, lightAt(moonRoom, linkedToken ?? undefined)), 'save') : null;
    if (bane) notation = `${notation}-${bane.dice}`;
    let extra = aura ? ` +${aura.bonus} (${aura.name})` : jack ? ` +${jack} (Jack of All Trades)` : '';
    const gb = kind === 'check' ? pendingRollBonus(linkedToken ?? undefined, 'check') : undefined;
    if (gb) {
      notation = `${notation}+${gb.dice}`;
      extra = ` +${gb.dice} (${gb.name})`;
    }
    rollDice(`${draft.name} · ${label}${effMode === 'advantage' ? ` (lợi thế${featAdv ? ` · ${featAdv}` : ''})` : effMode === 'disadvantage' ? ' (bất lợi)' : ''}${condTag}${bane ? ` · ${bane.why}` : ''}${extra}`, notation, {
      totalMin: floor?.totalMin,
      floorWhy: floor?.why.join(', ') || undefined,
    });
    if (gb && draft.tokenId) removeEffect(draft.tokenId, gb.id);
  };

  function set<K extends keyof CharacterSheet>(k: K, v: CharacterSheet[K]) {
    commit({ ...draft, [k]: v });
  }

  const placeToken = () => {
    const c = mapViewCenterCell() ?? { x: 0, y: 0 };
    send({ t: 'placeSheetToken', sheetId: draft.id, x: c.x, y: c.y });
  };
  const renameCharacter = () => {
    const name = window.prompt('Tên nhân vật:', draft.name)?.trim();
    if (name && name !== draft.name) set('name', name);
  };
  const linkToken = (t: Token) => {
    if (linkedToken && !window.confirm(`${draft.name} đã có token trên cảnh này. Đổi sang "${t.label}" và bỏ token cũ?`)) return;
    set('tokenId', t.id);
  };
  // the avatar's menu: everything about the character's token in one place, in play mode too
  const avatarMenu = (e: React.MouseEvent) => {
    const free = linkableTokens.filter((t) => t.id !== draft.tokenId && !t.godsBaneBlade && (isDmHere || t.controllerId === draft.ownerId));
    openContextMenu(
      e,
      [
        { icon: '🖼', label: 'Đổi ảnh (kho token / ảnh mới)', onClick: () => openTokenArt({ sheetId: draft.id }) },
        { icon: '✏', label: 'Đổi tên nhân vật', onClick: renameCharacter },
        ...(linkedToken ? [] : [{ icon: '📍', label: 'Đặt lên bản đồ', onClick: placeToken }]),
        {
          icon: '🔗',
          label: 'Gán token đang có trên bản đồ',
          disabled: !free.length,
          title: free.length ? undefined : 'Không có token nào của bạn chưa gán trên cảnh này',
          items: free.length ? free.map((t) => ({ label: t.label, onClick: () => linkToken(t) })) : undefined,
        },
        ...(linkedToken ? [{ icon: '✕', label: 'Bỏ gán token', onClick: () => set('tokenId', undefined) }] : []),
      ],
      draft.name,
    );
  };

  return (
    <div className="basic-tab" onContextMenu={d20MenuHandler(rollMode, setRollMode)}>
      <div className="bt-header">
        <TokenAvatar
          token={
            linkedToken ??
            (draft.tokenLook?.imageUrl ? { label: draft.name, color: draft.tokenLook.color ?? '#7a5a3a', imageUrl: draft.tokenLook.imageUrl } : null)
          }
          active={myTurn}
          sheetId={draft.id}
          onPick={() => openTokenArt({ sheetId: draft.id })}
          onMenu={avatarMenu}
        />
        <div className="bt-header-mid">
          <div className="bt-ident">
            <input
              className="bt-name"
              data-len={draft.name.length > 26 ? 'xl' : draft.name.length > 20 ? 'l' : draft.name.length > 15 ? 'm' : undefined}
              title={draft.name}
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
            />
            {multiClass && <ClassListEditor draft={draft} commit={commit} />}
            {!multiClass && (
              <input
                className="bt-class"
                placeholder="Lớp"
                value={draft.className}
                onChange={(e) => set('className', e.target.value)}
              />
            )}
            {!multiClass && (
              <>
                <input
                  className="bt-subclass"
                  list={`subclass-list-${draft.id}`}
                  placeholder="Subclass"
                  title="Subclass — features của subclass tự hiện bên dưới (gõ hoặc chọn từ gợi ý)"
                  value={draft.subclass ?? ''}
                  onChange={(e) => set('subclass', e.target.value || undefined)}
                />
                <datalist id={`subclass-list-${draft.id}`}>
                  {Array.from(
                    new Set(
                      SUBCLASS_DEFS.filter(
                        (d) => d.class.toLowerCase() === draft.className.trim().toLowerCase(),
                      ).map((d) => d.subclass),
                    ),
                  ).map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </>
            )}
            {SPECIES_DEFS.length > 0 && (
              <select
                className="bt-species"
                title="Species — đổi ở đây sẽ đổi luôn racial features, tốc độ và phép chủng tộc"
                value={draft.species ?? ''}
                onChange={(e) =>
                  commit(applySpecies(draft, findSpecies(SPECIES_DEFS, e.target.value), nanoIdish))
                }
              >
                <option value="">— Species —</option>
                {SPECIES_DEFS.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            {BACKGROUND_DEFS.length > 0 && (
              <select
                className="bt-background"
                title="Background — đổi ở đây sẽ đổi luôn skill proficiency và Origin Feat được cấp"
                value={draft.background ?? ''}
                onChange={(e) =>
                  commit(applyBackground(draft, findBackground(BACKGROUND_DEFS, e.target.value), nanoIdish))
                }
              >
                <option value="">— Background —</option>
                {BACKGROUND_DEFS.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            <label>
              Cấp
              <input
                type="number"
                min={1}
                max={20}
                value={draft.level}
                disabled={multiClass}
                title={multiClass ? 'Đa nghề: cấp tổng = tổng cấp các nghề (sửa ở danh sách nghề)' : undefined}
                onChange={(e) => {
                  const level = Number(e.target.value);
                  const leveled = { ...draft, level, proficiencyBonus: proficiencyByLevel(level) };
                  commit(
                    draft.species
                      ? syncSpeciesSpells(leveled, findSpecies(SPECIES_DEFS, draft.species), nanoIdish)
                      : leveled,
                  );
                }}
              />
            </label>
            {!multiClass && (
              <button
                className="bt-multi edit-only"
                title="Thêm nghề thứ hai (đa nghề / multiclass)"
                onClick={() =>
                  commit({
                    ...draft,
                    classes: [
                      { name: draft.className, subclass: draft.subclass, level: draft.level },
                      { name: '', level: 1 },
                    ],
                    subclass: undefined,
                  })
                }
              >
                + nghề phụ
              </button>
            )}
            <span className="bt-prof">
              {multiClass ? `Tổng cấp ${totalLevelOf(draft)} · ` : ''}Thành thạo {fmtMod(draft.proficiencyBonus)}
            </span>
            <button
              className="bt-setup edit-only"
              title="Tự điền save, kỹ năng class, HP và feature theo class + cấp"
              onClick={() => setShowSetup(true)}
            >
              ✨ Điền theo class
            </button>
            {showSetup && (
              <ClassSetup draft={draft} commit={commit} onClose={() => setShowSetup(false)} />
            )}
          </div>
          {!linkedToken && (
            <button
              className="bt-place"
              title="Đặt token nhân vật vào giữa khung bản đồ đang xem"
              onClick={placeToken}
            >
              📍 Đặt lên bản đồ
            </button>
          )}
          <label className="bt-tokenlink edit-only">
            Token đại diện
            <select
              value={draft.tokenId ?? ''}
              onChange={(e) => set('tokenId', e.target.value || undefined)}
            >
              <option value="">— chưa gán —</option>
              {linkableTokens.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          className={`end-turn-btn ${myTurn ? 'my-turn' : ''}`}
          disabled={!myTurn}
          title={myTurn ? 'Kết thúc lượt của bạn' : 'Chưa tới lượt bạn'}
          onClick={() => send({ t: 'initNext' })}
        >
          Kết thúc lượt
        </button>
      </div>

      {draft.currentHp <= 0 && <DeathSaveBanner draft={draft} commit={commit} />}
      <div className="bt-rollmode">
        <span>Kiểu tung d20:</span>
        <RollModeToggle mode={rollMode} onChange={setRollMode} />
      </div>

      <div className="bt-cols">
        {/* abilities */}
        <div className="bt-col">

          <div className="ability-head">
            <span>Chỉ số</span>
            <button className="link" onClick={() => setShowRolls((v) => !v)}>
              {showRolls ? '▴ ẩn roll & save' : '▾ roll & save'}
            </button>
          </div>
          <div className={`ability-strip ${showRolls ? 'expanded' : ''}`}>
            {ABILITIES.map((ab) => {
              const mod = abilityMod(draft.abilities[ab]);
              const prof = draft.saveProficiencies.includes(ab);
              // ability points stolen / given by effects: already in the score (server-kept), shown marked
              const scoreChange = draft.abilityFx?.[ab] ?? 0;
                            const fxTitle = scoreChange
                ? `Hiệu ứng đang ${scoreChange > 0 ? 'cộng' : 'trừ'} ${Math.abs(scoreChange)} điểm (gốc ${draft.abilities[ab] - scoreChange}) — đã tính vào mọi thứ, hết hiệu ứng tự trả lại`
                : undefined;
              return (
                <div
                  key={ab}
                  className="ab-cell"
                  onContextMenu={(e) => {
                    // the check / save buttons have their own menu (data-d20); the cell offers both
                    if ((e.target as Element).closest('[data-d20], input')) return;
                    const sv = saveBonus(draft, ab) + (ab === 'dex' ? coverDexSaveBonus(linkedToken?.cover) : 0);
                    const go = (kind: 'check' | 'save', m: RollMode) =>
                      kind === 'check' ? roll(`${ab.toUpperCase()} check`, mod, 'check', ab, m) : roll(`${ab.toUpperCase()} save`, sv, 'save', ab, m);
                    openContextMenu(
                      e,
                      [
                        { icon: '🎲', label: `Check ${fmtMod(mod)}`, onClick: () => go('check', rollMode) },
                        { icon: '▲', label: 'Check lợi thế', onClick: () => go('check', 'advantage') },
                        { icon: '▼', label: 'Check bất lợi', onClick: () => go('check', 'disadvantage') },
                        '-',
                        { icon: '🛡', label: `Save ${fmtMod(sv)}`, onClick: () => go('save', rollMode) },
                        { icon: '▲', label: 'Save lợi thế', onClick: () => go('save', 'advantage') },
                        { icon: '▼', label: 'Save bất lợi', onClick: () => go('save', 'disadvantage') },
                      ],
                      ABILITY_LABEL[ab],
                    );
                  }}
                >
                  <div className="ab-top">
                    <span className="ab-key">{ABILITY_LABEL[ab]}</span>
                    <input
                      type="checkbox"
                      className="ab-saveprof edit-only"
                      checked={prof}
                      title="Thành thạo cứu nguy (saving throw)"
                      onChange={(e) => toggleSaveProf(ab, e.target.checked)}
                    />
                  </div>
                  <div className="ab-mid">
                    <input
                      type="number"
                      className={`ab-score${scoreChange ? ' ab-fx' : ''}`}
                      title={fxTitle}
                      value={draft.abilities[ab]}
                      onChange={(e) =>
                        commit({
                          ...draft,
                          abilities: { ...draft.abilities, [ab]: Number(e.target.value) },
                        })
                      }
                    />
                    {showRolls && (
                      <span className={`ab-mod${scoreChange ? ' ab-fx' : ''}`} title={fxTitle ?? 'Modifier'}>
                        {fmtMod(mod)}
                        {scoreChange ? '*' : ''}
                      </span>
                    )}
                  </div>
                  {showRolls && (
                    <div className="ab-rolls">
                      <button
                        className="roll-btn sm"
                        data-d20={`${ABILITY_LABEL[ab]} check`}
                        onClick={() => roll(`${ab.toUpperCase()} check`, mod, 'check', ab)}
                      >
                        check
                      </button>
                      <button
                        className={`roll-btn sm ${prof ? 'prof' : ''}`}
                        data-d20={`${ABILITY_LABEL[ab]} save`}
                        title={ab === 'dex' && coverDexSaveBonus(linkedToken?.cover) ? 'Đã cộng che chắn của token vào save DEX' : undefined}
                        onClick={() => {
                          const cov = ab === 'dex' ? coverDexSaveBonus(linkedToken?.cover) : 0;
                          roll(`${ab.toUpperCase()} save${cov ? ` (+${cov} che chắn)` : ''}`, saveBonus(draft, ab) + cov, 'save', ab);
                        }}
                      >
                        save {fmtMod(saveBonus(draft, ab) + (ab === 'dex' ? coverDexSaveBonus(linkedToken?.cover) : 0))}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <p className="hint">Kỹ năng chuyển sang tab “Kỹ năng”.</p>
        </div>

        {/* combat + resources */}
        <div className="bt-col">
          <div className="bt-combat">
            <button
              className={`insp-badge ${draft.heroicInspiration ? 'on' : ''}`}
              title={
                draft.heroicInspiration
                  ? 'Đang có Heroic Inspiration — dùng cho 1 D20 Test bất kỳ (tự chọn Lợi thế khi tung), rồi bấm lại để tắt.'
                  : 'Chưa có Heroic Inspiration — bấm khi DM cấp.'
              }
              onClick={() => set('heroicInspiration', !draft.heroicInspiration)}
            >
              ✨
            </button>
            {/* AC / HP / speed in the same diamond frames as the token statblock */}
            <div className="sbx-core sheet-core">
              <StatDiamond label="AC" width={72} title={`Armor Class: ${ac.source}`}>
                {ac.ac}
              </StatDiamond>
              <StatDiamond
                label="HP"
                width={124}
                title="Hit Points hiện tại / tối đa · dòng dưới: HP tạm"
                unit={
                  <label className="sheet-temp" title="HP tạm">
                    tạm
                    <input
                      type="number"
                      className="play-keep"
                      aria-label="HP tạm"
                      value={draft.tempHp}
                      onChange={(e) => set('tempHp', Number(e.target.value))}
                    />
                  </label>
                }
              >
                <input
                  type="number"
                  className="play-keep sbx-hp"
                  aria-label="HP"
                  value={draft.currentHp}
                  onChange={(e) => set('currentHp', Number(e.target.value))}
                />
                <span className="sbx-slash">/</span>
                <span className="sheet-hpmax">{draft.maxHp}</span>
              </StatDiamond>
              <StatDiamond
                label="Tốc độ"
                width={96}
                unit={
                  computeOtherSpeeds(draft).length ? (
                    <span className="sheet-other-speeds">{computeOtherSpeeds(draft).map((o) => `${o.label.toLowerCase()} ${o.speed}`).join(' · ')}</span>
                  ) : (
                    'ft'
                  )
                }
                title={[speedInfo.notes.length ? speedInfo.notes.join(', ') : 'Tốc độ đi bộ', ...computeOtherSpeeds(draft).map((o) => `${o.label} ${o.speed} ft${o.walk ? ' (bằng tốc độ đi bộ)' : ''}`)].join(' · ')}
              >
                {speedInfo.speed}
              </StatDiamond>
            </div>
            <label className="edit-only">
              AC ghi đè
              <input
                type="number"
                placeholder="—"
                value={draft.acOverride ?? ''}
                onChange={(e) =>
                  set('acOverride', e.target.value === '' ? null : Number(e.target.value))
                }
              />
            </label>
            <label className="edit-only">
              HP tối đa
              <input
                type="number"
                value={draft.maxHp}
                onChange={(e) => set('maxHp', Number(e.target.value))}
              />
            </label>
            <label className="edit-only">
              Tốc độ gốc
              <input
                type="number"
                value={draft.speed}
                onChange={(e) => set('speed', Number(e.target.value))}
              />
              {speedInfo.notes.length > 0 && (
                <span className="hint" title={speedInfo.notes.join(', ')}>
                  = {speedInfo.speed} ft ({speedInfo.notes.join(', ')})
                </span>
              )}
            </label>
            {(['climb', 'swim', 'fly'] as const).map((k) => {
              const v = draft.otherSpeeds?.[k];
              const setOther = (nv: number | 'walk' | undefined) => {
                const next = { ...(draft.otherSpeeds ?? {}) };
                if (nv === undefined) delete next[k];
                else next[k] = nv;
                set('otherSpeeds', next);
              };
              return (
                <label key={k} className="edit-only">
                  Tốc độ {OTHER_SPEED_LABEL[k].toLowerCase()}
                  <input
                    type="number"
                    placeholder="—"
                    disabled={v === 'walk'}
                    value={v === 'walk' ? speedInfo.speed : (v ?? '')}
                    onChange={(e) => setOther(e.target.value === '' || Number(e.target.value) <= 0 ? undefined : Number(e.target.value))}
                  />
                  <span className="hint">
                    <input type="checkbox" checked={v === 'walk'} onChange={(e) => setOther(e.target.checked ? 'walk' : undefined)} /> bằng tốc độ đi bộ
                  </span>
                </label>
              );
            })}
            <button
              className="roll-btn"
              data-d20="Initiative"
              title="Tung initiative và đưa lên thanh initiative"
              onClick={() =>
                rollInitiativeForMe(
                  draft.name,
                  initiativeBonus(draft),
                  draft.tokenId,
                  // Feral Instinct: Advantage on Initiative; the moon: disadvantage in dim light / darkness
                  combineRollModes(
                    passiveHas(draft, 'initiativeAdvantage') ? (rollMode === 'disadvantage' ? 'normal' : 'advantage') : rollMode,
                    (() => {
                      const r = useStore.getState().room;
                      return r && moonInitiativeDisadvantage(r.moon?.key, moonLight(r.moon?.key, lightAt(r, linkedToken ?? undefined))) ? 'disadvantage' : 'normal';
                    })(),
                  ),
                )
              }
            >
              ⚔ Init {fmtMod(initiativeBonus(draft))}
            </button>
          </div>
          {/* rests, Exhaustion, Madness, Hit Dice: folded so the actions below come up the sheet;
              the summary keeps what matters in a fight (exhaustion, madness) in view */}
          <details className="bt-rest">
            <summary>
              🏕 Nghỉ &amp; hồi phục
              <span className="bt-rest-sum">
                {hitDicePools(draft)
                  .map((p) => `HD d${p.die} ${p.left}/${p.max}`)
                  .join(' · ')}
                {draft.exhaustion ? <b className="warn"> · Kiệt sức {draft.exhaustion}</b> : null}
                {draft.madness?.length ? <b className="warn"> · Madness {draft.madness.length}</b> : null}
              </span>
            </summary>
            <div className="bt-rest-row">
              <button
                className="rest"
                onClick={() => commit(withSpeciesRest(withSubclassRest(applyShortRest(draft), 'short'), 'short'))}
              >
                Nghỉ ngắn
              </button>
              <button
                className="rest"
                onClick={() => {
                  // a moon may ask for a save before the long rest does anything
                  const r = useStore.getState().room;
                  const lr = moonRules(r?.moon?.key)?.longRestSave;
                  if (lr && !(lr.askShelter && window.confirm(`${r?.moon?.name}: nghỉ dài có mái che không? (có mái che thì không phải save)`))) {
                    const d20 = 1 + Math.floor(Math.random() * 20);
                    const total = d20 + saveBonus(draft, lr.ability);
                    const ok = d20 !== 1 && (d20 === 20 || total >= lr.dc);
                    void rollDice(`${draft.name} · nghỉ dài dưới ${r?.moon?.name}: ${lr.ability.toUpperCase()} cứu d20 ${d20} → ${total} vs DC ${lr.dc} — ${ok ? 'được nghỉ' : 'KHÔNG hưởng lợi ích'}`, String(total));
                    if (!ok && !window.confirm('Trượt save: theo luật trăng, nghỉ dài không có tác dụng. Vẫn áp nghỉ dài (DM cho phép)?')) return;
                  }
                  commit(applyLongRest(draft));
                }}
              >
                Nghỉ dài
              </button>
              <button
                className="rest edit-only"
                title="Test-only: hồi hết Action/Bonus/Reaction của token + toàn bộ tài nguyên nhân vật (như Nghỉ dài), để tiện thử lại một tình huống mà không cần đợi qua lượt/qua đêm thật"
                onClick={() => {
                  commit({ ...applyLongRest(draft), sneakAttackArmed: false, boomingBladeArmed: false });
                  if (linkedToken) send({ t: 'resetTurnUsed', tokenId: linkedToken.id });
                }}
              >
                🔧 Reset (test)
              </button>
              <ExhaustionStepper value={draft.exhaustion} onChange={(v) => commit({ ...draft, exhaustion: v })} />
            </div>
            <MadnessPanel sheet={draft} commit={commit} />
            <HitDice draft={draft} />
          </details>
          <Resources draft={draft} commit={commit} />
        </div>
      </div>

      {/* actions economy — kept right after stats, above the reference text below, since this is
          what gets used every turn */}
      <div className="bt-actions">
        <h4 className="bta-title">Hành động</h4>
        {/* Target bar: big, always visible (sticky while the sheet scrolls) — every attack/spell
            row below aims at this, so it must be impossible to miss. */}
        <div className={`target-bar ${targetId ? 'has' : ''}`}>
          <span className="tb-title">🎯 Mục tiêu</span>
          <TargetPicker
            tokens={tokens}
            self={linkedToken}
            sheets={allSheets}
            targetId={targetId}
            onPick={setTargetId}
            maxReach={maxReach}
          />
          {targetToken && (
            <span className="tb-stats">
              {typeof targetToken.armorClass === 'number' && <span>🛡 AC {targetToken.armorClass}</span>}
              {targetToken.healthTier && (
                <span title="AC / HP của kẻ địch được giấu — chỉ thấy tình trạng">
                  {HEALTH_TIER_VI[targetToken.healthTier].icon} {HEALTH_TIER_VI[targetToken.healthTier].text}
                </span>
              )}
              {typeof targetToken.currentHp === 'number' && typeof targetToken.maxHp === 'number' && (
                <span>
                  ♥ {targetToken.currentHp}/{targetToken.maxHp}
                </span>
              )}
            </span>
          )}
        </div>
        {(() => {
          const mine = (tokens.find((t) => t.id === targetId)?.effects ?? []).filter(
            (e) => e.sourceSheetId === draft.id,
          );
          if (mine.length === 0) return null;
          return (
            <div className="my-effects">
              {mine.map((e) => (
                <span key={e.id} className="eff-chip">
                  {e.name}
                  {e.rider ? ` +${e.rider.dice}` : ''}
                  {e.concentration ? ' 🧠' : ''}
                  <button className="link" onClick={() => removeEffect(targetId, e.id)}>
                    ✕
                  </button>
                </span>
              ))}
            </div>
          );
        })()}

        <FeatureRiderBar sheet={draft} commit={commit} />
        <EconomyBar token={linkedToken} sheet={draft} />
        <TurnActions sheet={draft} token={linkedToken} targetId={targetId} rollMode={rollMode} />

        {(['action', 'bonus', 'reaction'] as ActionType[]).map((type) => {
          const list = actions.filter((a) => a.actionType === type);
          const others = actions.filter(
            (a) => (a.actionType === 'free' || a.actionType === 'other') && type === 'action',
          );
          const rows = type === 'action' ? [...list, ...others] : list;
          if (rows.length === 0) return null;
          return (
            <div key={type} className="action-group">
              <span className="ag-label">{ACTION_LABEL[type]}</span>
              {rows.map((a) => {
                const flurryActive = Boolean(linkedToken?.turnUsed?.monkFlurryActive);
                const trySpend = (attack: boolean) => {
                  const kind = economyKindOf(a.actionType);
                  if (!kind) return true;
                  const maxAttacks =
                    a.id === 'monk-unarmed-bonus' ? monkBonusUnarmedMax(draft, flurryActive) : a.id.startsWith('offhand:') ? 1 : attacksPerAction(draft);
                  return spendEconomy(draft.tokenId || undefined, kind, { attack, maxAttacks });
                };
                // Firearms: an empty / jammed gun can't fire; each shot spends a round from the barrel.
                const gun = a.id.startsWith('weapon:') ? draft.inventory.find((it) => `weapon:${it.id}` === a.id && it.firearm) : undefined;
                const commitItem = (it: InventoryItem) => commit({ ...draft, inventory: draft.inventory.map((x) => (x.id === it.id ? it : x)) });
                const steady = gun?.firearm?.steadyArmed ? { ...a, name: `${a.name} (Steady)`, attackBonus: (a.attackBonus ?? 0) + draft.proficiencyBonus } : a;
                // armed feature riders that change the attack roll (e.g. −5 to hit / +10 damage)
                const atkMod = typeof steady.attackBonus === 'number' ? featureAttackMod(draft, attackKindOf(steady), steady) : 0;
                const rowAction = atkMod ? { ...steady, name: `${steady.name} (${atkMod > 0 ? '+' : ''}${atkMod})`, attackBonus: steady.attackBonus! + atkMod } : steady;
                const rowParts = actionDamageParts(draft, a, linkedToken?.effects, { monkFlurryActive: flurryActive });
                const spendRow = (attack: boolean) => {
                  if (gun && attack) {
                    if (gun.firearm!.spreadFire) {
                      flashError(`${gun.name} không bắn thường được: dùng nút 🔺 Phun.`);
                      return false;
                    }
                    const c = canFire(gun);
                    if (!c.ok) {
                      flashError(`${gun.name}: ${c.reason}`);
                      return false;
                    }
                  }
                  if (!trySpend(attack)) return false;
                  if (gun && attack) commitItem(afterShots(gun));
                  return true;
                };
                return (
                <Fragment key={a.id}>
                <ActionRow
                  key={a.id}
                  action={rowAction}
                  parts={rowParts}
                  onSpend={spendRow}
                  sheetName={draft.name}
                  savage={passiveHas(draft, 'savageAttacker')}
                  attacker={{ sheetId: draft.id, tokenId: draft.tokenId || undefined }}
                  targetId={targetId}
                  targetName={targetName}
                  rollMode={rollMode}
                  rollDice={rollDice}
                  attackRoll={attackRoll}
                  damageRoll={damageRoll}
                  onFired={() => {
                    const jaegerArmed = !!draft.jaeger?.armedFinisher;
                    const featArmed = (draft.featureRidersArmed ?? []).length > 0;
                    const onceOn = draft.damageRiders.some((r) => r.once && r.enabled);
                    const strikeArmed = !!draft.cunningArmed?.length || !!draft.brutalArmed?.length || !!draft.sneakSteal?.sacrifice;
                    if (!draft.sneakAttackArmed && !draft.boomingBladeArmed && !jaegerArmed && !featArmed && !onceOn && !strikeArmed) return;
                    commit({
                      ...draft,
                      featureRidersArmed: [],
                      // one-shot riders (Smite…) switch off once their damage has been rolled
                      damageRiders: draft.damageRiders.map((r) => (r.once && r.enabled ? { ...r, enabled: false } : r)),
                      sneakAttackArmed: false,
                      boomingBladeArmed: false,
                      cunningArmed: [],
                      brutalArmed: [],
                      // the steal target stays picked; the die given up is spent
                      ...(draft.sneakSteal?.sacrifice ? { sneakSteal: { pick: draft.sneakSteal.pick } } : {}),
                      // an armed Jaeger Finisher expends all Momentum dice once its damage is rolled
                      ...(jaegerArmed ? { jaeger: expendJaegerMomentum(draft) } : {}),
                    });
                  }}
                  grapple={
                    (a.id === 'unarmed' || a.id === 'monk-unarmed') && targetId
                      ? {
                          dc: grappleDc(draft),
                          grappling: (
                            tokens.find((t) => t.id === targetId)?.effects ?? []
                          ).some(
                            (e) => e.sourceSheetId === draft.id && e.condition === 'grappled',
                          ),
                          onToggle: (release: boolean) => {
                            // A plain grapple attempt spends an attack, same as any other swing
                            // (2024 RAW) — releasing an existing grapple is free.
                            if (!release && !trySpend(true)) return;
                            grapple({
                              targetTokenId: targetId,
                              dc: grappleDc(draft),
                              label: `${draft.name} · Vật lộn`,
                              sourceSheetId: draft.id,
                              sourceTokenId: draft.tokenId || undefined,
                              release,
                            });
                          },
                        }
                      : undefined
                  }
                  grapplerCombo={
                    hasGrappler && (a.id === 'unarmed' || a.id === 'monk-unarmed') && targetId
                      ? {
                          dc: grappleDc(draft),
                          used: grapplerComboUsed,
                          onFire: () => {
                            if (!trySpend(true)) return;
                            markGrapplerComboUsed();
                            void attackRoll({
                              label: `${draft.name} · ${a.name} (Punch and Grab)`,
                              attackBonus: a.attackBonus!,
                              rollMode,
                              damageParts: actionDamageParts(draft, a, linkedToken?.effects),
                              targetTokenId: targetId,
                              attackerSheetId: draft.id,
                              attackerTokenId: draft.tokenId || undefined,
                              attackRange: attackRangeOf(a),
                              attackKind: attackKindOf(a),
                              grappleOnHit: { dc: grappleDc(draft) },
                            });
                          },
                        }
                      : undefined
                  }
                  cleaveReady={!!linkedToken?.turnUsed?.cleaveReady && !linkedToken?.turnUsed?.cleaveUsed}
                  outOfReach={isDmHere ? null : reachBlock(rowAction)}
                  onToggleRange={
                    a.id === 'unarmed' || a.id === 'monk-unarmed' || a.id.startsWith('offhand:') || !rangeSwitchable(a)
                      ? undefined
                      : () => {
                          const next: AttackRange = attackRangeOf(a) === 'melee' ? 'ranged' : 'melee';
                          if (a.id.startsWith('weapon:')) {
                            const itemId = a.id.slice('weapon:'.length);
                            commit({
                              ...draft,
                              inventory: draft.inventory.map((it) =>
                                it.id === itemId ? { ...it, attackRange: next } : it,
                              ),
                            });
                          } else {
                            commit({
                              ...draft,
                              actions: draft.actions.map((x) => (x.id === a.id ? { ...x, attackRange: next } : x)),
                            });
                          }
                        }
                  }
                  onDelete={
                    a.source === 'weapon'
                      ? undefined
                      : () => commit({ ...draft, actions: draft.actions.filter((x) => x.id !== a.id) })
                  }
                />
                {gun && (
                  <FirearmControls
                    sheet={draft}
                    item={gun}
                    action={rowAction}
                    parts={rowParts}
                    targetId={targetId || undefined}
                    targetName={targetName}
                    commitItem={commitItem}
                    trySpend={trySpend}
                  />
                )}
                </Fragment>
                );
              })}
            </div>
          );
        })}
        {actions.length === 0 && (
          <p className="empty">Chưa có hành động. Trang bị vũ khí hoặc thêm bên dưới.</p>
        )}

        <ActionEditor draft={draft} commit={commit} />

      </div>

      {/* reference text — class/species/background/subclass; collapsed by default below the
          quick-action toggles and the action list, so they don't push actual gameplay out of view */}
      <div className="cf-reference">
        {jaegerLevel(draft) > 0 && (
          <div className="cf-quick">
            <JaegerFeatures draft={draft} commit={commit} />
          </div>
        )}
        <ClassFeatures draft={draft} commit={commit} />
        <SpeciesFeatures draft={draft} commit={commit} />
        <BackgroundFeatures draft={draft} />
        <SubclassFeatures draft={draft} commit={commit} targetId={targetId} />
      </div>
    </div>
  );
}

function ActionRow({
  action,
  parts,
  sheetName,
  attacker,
  targetId,
  targetName,
  rollMode,
  rollDice,
  attackRoll,
  damageRoll,
  onFired,
  onSpend,
  grapple,
  grapplerCombo,
  onToggleRange,
  outOfReach,
  onDelete,
  cleaveReady,
  savage,
}: {
  action: SheetAction;
  parts: DamagePart[];
  sheetName: string;
  attacker: { sheetId?: string; tokenId?: string };
  targetId: string;
  targetName: string;
  rollMode: RollMode;
  rollDice: (label: string, notation: string, opts?: { best2?: { why: string; sheetId?: string } }) => Promise<void>;
  /** The sheet has Savage Attacker: a weapon damage roll with no target is rolled twice, the higher kept. */
  savage?: boolean;
  attackRoll: (p: {
    label: string;
    attackNotation?: string;
    damageParts: DamagePart[];
    targetTokenId?: string;
    attackBonus?: number;
    rollMode?: RollMode;
    attackerSheetId?: string;
    attackerTokenId?: string;
    attackRange?: AttackRange;
    attackKind?: 'weapon' | 'spell';
    rangeText?: string;
    reachFeet?: number;
    mastery?: SheetAction['mastery'];
    cleave?: boolean;
  }) => Promise<void>;
  damageRoll: (
    label: string,
    parts: DamagePart[],
    targetTokenId: string,
    attacker?: { sheetId?: string; tokenId?: string },
  ) => Promise<void>;
  /** Called before the row's primary roll; false = the player cancelled (economy already spent). */
  onSpend?: (attack: boolean) => boolean;
  onFired?: () => void;
  grapple?: {
    dc: number;
    grappling: boolean;
    /** A plain grapple attempt (release=false) spends an attack like any other swing. */
    onToggle: (release: boolean) => void;
  };
  /** Grappler feat "Punch and Grab": one button that rolls to hit and, on a hit, deals damage
   *  AND attempts the grapple — capped to once per turn. */
  grapplerCombo?: {
    dc: number;
    used: boolean;
    onFire: () => void;
  };
  onToggleRange?: () => void;
  /** The current target is out of this attack's reach / range (a player can't attack it). */
  outOfReach?: string | null;
  onDelete?: () => void;
  /** Cleave mastery earned an extra attack this turn: fire it at the current target. */
  cleaveReady?: boolean;
}) {
  const base = `${sheetName} · ${action.name}`;
  const isAttack = typeof action.attackBonus === 'number' && parts.length > 0;
  const combinedDamage = parts.map((p) => p.dice).join(' + ');
  const damageLabel = parts
    .map((p) => `${p.dice}${p.type ? ' ' + (p.type.startsWith('random:') ? 'loại ngẫu nhiên' : p.type) : ''}`)
    .join(' + ');
  return (
    <div className={`action-row ${action.source === 'weapon' ? 'derived' : ''}`}>
      <span className="ar-name" title={action.description}>
        {action.name}
        {action.source === 'weapon' && <em> · trang bị</em>}
        {action.source === 'wildShape' && <em> · 🐾 hình thú</em>}
      </span>
      <span className="ar-detail">
        {isAttack
          ? `${fmtMod(action.attackBonus!)} · ${damageLabel}`
          : action.save
            ? `DC ${action.save.dc} ${action.save.ability.toUpperCase()}`
            : action.notation || action.description || ''}
        {action.range ? <em className="ar-range"> · tầm {action.range}</em> : null}
      </span>
      {isAttack && (
        <button
          className={`range-tag ${attackRangeOf(action)}`}
          disabled={!onToggleRange}
          title={
            !onToggleRange
              ? `${attackRangeOf(action) === 'melee' ? 'Cận chiến' : 'Tầm xa'} — theo vũ khí, không đổi được (chỉ vũ khí Thrown mới chọn đánh hay ném)`
              : attackRangeOf(action) === 'melee'
                ? 'Cận chiến — bấm để chuyển sang ném (tầm xa đánh sát địch bị bất lợi)'
                : 'Tầm xa / ném — bấm để đổi sang cận chiến'
          }
          onClick={onToggleRange}
        >
          {attackRangeOf(action) === 'melee' ? '⚔ cận' : '🏹 xa'}
        </button>
      )}
      {isAttack && targetId && (
        <button
          className="roll-btn strong"
          data-d20={action.name}
          disabled={!!outOfReach}
          title={outOfReach ?? undefined}
          onClick={() => {
            if (!confirmAllyTarget(targetId, attacker.tokenId)) return;
            if (onSpend && !onSpend(true)) return;
            void attackRoll({
              label: `${base} → ${targetName}`,
              attackBonus: action.attackBonus!,
              rollMode,
              damageParts: parts,
              targetTokenId: targetId,
              attackerSheetId: attacker.sheetId,
              attackerTokenId: attacker.tokenId,
              attackRange: attackRangeOf(action),
              attackKind: attackKindOf(action),
              rangeText: action.range ?? action.description,
              reachFeet: action.reachFeet,
              mastery: action.mastery,
            });
            // Armed riders (Sneak Attack, Booming Blade, Finishers…) are disarmed by the server on a hit.
          }}
        >
          {outOfReach ? '⛔ ngoài tầm' : `⚔ ${targetName}`}
        </button>
      )}
      {isAttack && targetId && cleaveReady && action.mastery?.kind === 'cleave' && action.baseDamage && (
        <button
          className="roll-btn"
          data-d20="Cleave"
          title="Cleave: đòn thêm vào 1 kẻ khác trong 5 ft của mục tiêu đầu (trong tầm với), không cộng điểm chỉ số vào sát thương. 1 lần/lượt, không tốn đòn."
          onClick={() =>
            void attackRoll({
              label: `${base} · Cleave → ${targetName}`,
              attackBonus: action.attackBonus!,
              rollMode,
              // the weapon's own dice without the ability modifier; the other parts stay
              damageParts: parts.map((p, i) => (i === 0 ? { ...p, dice: action.baseDamage! } : p)),
              targetTokenId: targetId,
              attackerSheetId: attacker.sheetId,
              attackerTokenId: attacker.tokenId,
              attackRange: 'melee',
              attackKind: 'weapon',
              rangeText: action.range,
              reachFeet: action.reachFeet,
              cleave: true,
            })
          }
        >
          🪓 Cleave → {targetName}
        </button>
      )}
      {isAttack && !targetId && (
        <button
          className="roll-btn"
          data-d20={action.name}
          title="Chưa chọn mục tiêu: tung đòn đánh và tung luôn sát thương nếu trúng (20 tự nhiên = chí mạng). DM phân xử trúng hay trượt."
          onClick={() => {
            if (!allowNoTarget(attacker.tokenId)) return;
            if (onSpend && !onSpend(true)) return;
            void attackRoll({
              label: `${base} (đánh)`,
              attackBonus: action.attackBonus!,
              rollMode,
              damageParts: parts,
              attackerSheetId: attacker.sheetId,
              attackerTokenId: attacker.tokenId,
              attackRange: attackRangeOf(action),
              attackKind: attackKindOf(action),
              rangeText: action.range ?? action.description,
            });
            onFired?.(); // the damage is rolled with it: one-shot riders are spent
          }}
        >
          đánh
        </button>
      )}
      {parts.length > 0 && (
        <button
          className="roll-btn"
          onClick={() => {
            if (isAttack && !targetId && !allowNoTarget(attacker.tokenId)) return;
            if (!isAttack && onSpend && !onSpend(false)) return; // damage-only rows spend on their roll
            if (targetId) void damageRoll(`${base} → ${targetName}`, parts, targetId, attacker);
            else {
              // No target: the server can't see the hit, so disarm the riders here.
              void rollDice(`${base} (sát thương)`, combinedDamage, savage && attackKindOf(action) === 'weapon' ? { best2: { why: 'Savage Attacker', sheetId: attacker.sheetId } } : undefined);
              onFired?.();
            }
          }}
        >
          {targetId ? 'sát thương' : 'dmg'}
        </button>
      )}
      {action.notation && !action.damage && (
        <button className="roll-btn" onClick={() => { if (onSpend && !onSpend(false)) return; void rollDice(base, action.notation!); }}>
          tung
        </button>
      )}
      {grapple && (
        <button
          className={`roll-btn grapple ${grapple.grappling ? 'on' : ''}`}
          title={
            grapple.grappling
              ? `Thả ${targetName}`
              : `Vật lộn ${targetName} (tốn 1 đòn tấn công, không gây sát thương — mục tiêu cứu STR/DEX vs DC ${grapple.dc})`
          }
          onClick={() => grapple.onToggle(grapple.grappling)}
        >
          {grapple.grappling ? '✋ thả' : `🤼 vật lộn DC${grapple.dc}`}
        </button>
      )}
      {grapplerCombo && targetId && (
        <button
          className="roll-btn strong"
          data-d20="Punch and Grab"
          disabled={grapplerCombo.used}
          title={
            grapplerCombo.used
              ? 'Punch and Grab (Grappler) đã dùng lượt này'
              : `Punch and Grab: trúng thì vừa gây sát thương vừa vật lộn ${targetName} (DC ${grapplerCombo.dc}) — 1 lần/lượt`
          }
          onClick={grapplerCombo.onFire}
        >
          🥊 Punch &amp; Grab
        </button>
      )}
      {onDelete && (
        <button className="link" onClick={onDelete}>
          ✕
        </button>
      )}
    </div>
  );
}

function ActionEditor({ draft, commit }: EditorCtx) {
  function upd(id: string, patch: Partial<SheetAction>) {
    commit({ ...draft, actions: draft.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  }
  return (
    <details className="action-editor">
      <summary>Sửa / thêm hành động</summary>
      {draft.actions.map((a) => (
        <div key={a.id} className="ae-row-wrap">
        <div className="ae-row">
          <input value={a.name} placeholder="Tên" onChange={(e) => upd(a.id, { name: e.target.value })} />
          <select
            value={a.actionType}
            onChange={(e) => upd(a.id, { actionType: e.target.value as ActionType })}
          >
            <option value="action">Action</option>
            <option value="bonus">Bonus</option>
            <option value="reaction">Reaction</option>
            <option value="free">Free</option>
            <option value="other">Khác</option>
          </select>
          <input
            type="number"
            placeholder="+đánh"
            value={a.attackBonus ?? ''}
            title="Để trống nếu không phải đòn đánh"
            onChange={(e) =>
              upd(a.id, { attackBonus: e.target.value === '' ? undefined : Number(e.target.value) })
            }
          />
          <input
            placeholder="dmg 2d6+8"
            value={a.damage ?? ''}
            onChange={(e) => upd(a.id, { damage: e.target.value || undefined })}
          />
          <DamageTypeSelect
            value={a.damageType}
            onChange={(v) => upd(a.id, { damageType: v })}
          />
          <input
            placeholder="roll khác"
            value={a.notation ?? ''}
            onChange={(e) => upd(a.id, { notation: e.target.value || undefined })}
          />
          <input
            className="ae-range"
            placeholder="tầm"
            value={a.range ?? ''}
            onChange={(e) => upd(a.id, { range: e.target.value || undefined })}
          />
          <FormulaHint notation={a.damage || a.notation || ''} />
          <button className="link" onClick={() => commit({ ...draft, actions: draft.actions.filter((x) => x.id !== a.id) })}>
            ✕
          </button>
        </div>
        <ExtraDamageEditor
          parts={a.extraDamage}
          onChange={(parts) => upd(a.id, { extraDamage: parts })}
        />
        </div>
      ))}
      <button
        onClick={() =>
          commit({
            ...draft,
            actions: [
              ...draft.actions,
              { id: nanoIdish(), name: 'Hành động mới', actionType: 'action', source: 'manual' },
            ],
          })
        }
      >
        + Thêm
      </button>
    </details>
  );
}

/* -------------------------------------------------------------- Resources */

function Resources({ draft, commit }: EditorCtx) {
  function setRes(id: string, used: number) {
    commit({
      ...draft,
      resources: draft.resources.map((r) =>
        r.id === id ? { ...r, used: Math.max(0, Math.min(r.max, used)) } : r,
      ),
    });
  }
  function setSlot(level: number, used: number) {
    commit({
      ...draft,
      spellSlots: draft.spellSlots.map((s) =>
        s.level === level ? { ...s, used: Math.max(0, Math.min(s.max, used)) } : s,
      ),
    });
  }
  function setPact(patch: Partial<NonNullable<typeof draft.pactSlots>>) {
    if (!draft.pactSlots) return;
    commit({ ...draft, pactSlots: { ...draft.pactSlots, ...patch } });
  }
  const caster = casterTypeOf(draft);
  // Vancian slots for full / half / third casters; pact slots for Warlock only.
  const showVancian = caster === 'full' || caster === 'half' || caster === 'third';
  const showPact = caster === 'pact';

  return (
    <div className="resources">
      {draft.resources.map((r) => (
        <div key={r.id} className="res-row">
          <input
            className="res-name"
            value={r.name}
            onChange={(e) =>
              commit({
                ...draft,
                resources: draft.resources.map((x) =>
                  x.id === r.id ? { ...x, name: e.target.value } : x,
                ),
              })
            }
          />
          <Pips max={r.max} used={r.used} onChange={(u) => setRes(r.id, u)} />
          <input
            type="number"
            className="res-max"
            value={r.max}
            title="Tối đa"
            onChange={(e) =>
              commit({
                ...draft,
                resources: draft.resources.map((x) =>
                  x.id === r.id ? { ...x, max: Math.max(0, Number(e.target.value)) } : x,
                ),
              })
            }
          />
          <select
            value={r.recharge}
            title="Hồi khi"
            onChange={(e) =>
              commit({
                ...draft,
                resources: draft.resources.map((x) =>
                  x.id === r.id ? { ...x, recharge: e.target.value as never } : x,
                ),
              })
            }
          >
            <option value="short">ngắn</option>
            <option value="long">dài</option>
            <option value="other">khác</option>
          </select>
          <button
            className="link"
            onClick={() =>
              commit({ ...draft, resources: draft.resources.filter((x) => x.id !== r.id) })
            }
          >
            ✕
          </button>
        </div>
      ))}

      {showVancian &&
        draft.spellSlots
          .slice()
          .sort((a, b) => a.level - b.level)
          .map((s) => (
            <div key={s.level} className="res-row">
              <span className="res-name slot">Ô {s.level}</span>
              <Pips max={s.max} used={s.used} onChange={(u) => setSlot(s.level, u)} />
              <span className="res-max ro">/{s.max}</span>
            </div>
          ))}

      {showPact && draft.pactSlots && (
        <div className="res-row">
          <span className="res-name slot pact" title="Warlock Pact Magic — hồi khi nghỉ ngắn hoặc dài">
            Pact ô {draft.pactSlots.level}
          </span>
          <Pips
            max={draft.pactSlots.max}
            used={draft.pactSlots.used}
            onChange={(u) => setPact({ used: Math.max(0, Math.min(draft.pactSlots!.max, u)) })}
          />
          <span className="res-max ro">/{draft.pactSlots.max}</span>
        </div>
      )}

      {caster !== 'none' && (
        <p className="hint">Ô phép tự tính theo class &amp; cấp (5e 2024) — chỉnh cấp/nghề ở tab Phép.</p>
      )}

      <div className="res-add">
        <button
          onClick={() =>
            commit({
              ...draft,
              resources: [
                ...draft.resources,
                { id: nanoIdish(), name: 'Tài nguyên', max: 3, used: 0, recharge: 'short' },
              ],
            })
          }
        >
          + Tài nguyên
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------ Class features */

function FocusPips({
  max,
  used,
  onChange,
}: {
  max: number;
  used: number;
  onChange: (u: number) => void;
}) {
  return (
    <span className="cf-pips">
      {Array.from({ length: max }).map((_, i) => (
        <button
          key={i}
          className={`cf-pip ${i < used ? 'used' : ''}`}
          title="Dùng / hồi điểm"
          onClick={() => onChange(i < used ? i : i + 1)}
        >
          ●
        </button>
      ))}
      <em>
        {max - used}/{max}
      </em>
    </span>
  );
}

function ClassFeatures({ draft, commit }: EditorCtx) {
  const send = useStore((s) => s.send);
  const room = useStore((s) => s.room);
  const linkedToken = room?.tokens.find((t) => t.id === draft.tokenId);
  const activateWoodWose = useStore((s) => s.activateWoodWose);
  const spendEconomy = useStore((s) => s.spendEconomy);
  const spendTurn = (kind: 'action' | 'bonus' | 'reaction') => spendEconomy(draft.tokenId || undefined, kind);
  const tokenDash = useStore((s) => s.tokenDash);
  const turnAction = useStore((s) => s.turnAction);
  const feats = derivedClassFeatures(draft);
  const hasBoomingBlade = draft.spells.some((sp) => sp.name === 'Booming Blade');
  if (feats.length === 0 && !hasBoomingBlade) return null;
  const rl = rogueLevel(draft);
  const bl = barbarianLevel(draft);
  const ml = monkLevel(draft);
  const wl = warlockLevel(draft);
  const dl = druidLevel(draft);
  const set = (patch: Partial<CharacterSheet>) => commit({ ...draft, ...patch });
  const wsMax = wildShapeMax(draft);
  const wsUsed = Math.min(draft.wildShapeUsed ?? 0, wsMax);
  // Circlet of Natural Rejuvenation: each Wild Shape use spent grants temp HP (never stacks — larger wins).
  const circletHp = circletTempHp(draft);
  const spendWildShape = (used: number) =>
    set({ wildShapeUsed: used, ...(circletHp > 0 ? { tempHp: Math.max(draft.tempHp ?? 0, circletHp) } : {}) });

  const sneakDice = sneakAttackDice(draft);
  const sneakSpent = usedThisTurn(draft, 'sneak', room?.initiative);
  const boomingBladeTier =
    totalLevelOf(draft) >= 17 ? 4 : totalLevelOf(draft) >= 11 ? 3 : totalLevelOf(draft) >= 5 ? 2 : 1;
  const rMax = rageMax(draft);
  const rUsed = Math.min(draft.rageUsed ?? 0, rMax);
  const rBonus = rageDamageBonus(draft);
  const fMax = monkFocusMax(draft);
  const fUsed = Math.min(draft.focusUsed ?? 0, fMax);
  const spendFocus = (n = 1) => set({ focusUsed: Math.min(fMax, fUsed + n) });
  const flurryActive = Boolean(linkedToken?.turnUsed?.monkFlurryActive);
  // Flurry of Blows: spend 1 Focus Point to raise this turn's Bonus Action Unarmed Strike (see
  // `allActions`'s 'monk-unarmed-bonus' row, in the action list below) from 1 free strike to 2 (3
  // from level 10). The strikes themselves are rolled from that row, same as any other attack —
  // this button only pays the cost and flags the turn; `monkFlurryActive` clears automatically
  // with the rest of `turnUsed` when this token's next turn starts.
  const spendFlurry = () => {
    if (fUsed >= fMax) return;
    spendFocus();
    if (linkedToken) send({ t: 'setTurnUsed', tokenId: linkedToken.id, patch: { monkFlurryActive: true } });
  };
  // Step of the Wind (1 Focus): Dash + Disengage as one Bonus Action — Dash pays it and adds the Speed again
  const stepOfTheWind = () => {
    if (fUsed >= fMax) return;
    if (linkedToken) {
      if (!tokenDash(linkedToken.id, 'bonus')) return;
      turnAction(linkedToken.id, 'disengage');
    }
    spendFocus();
  };
  // Patient Defense (1 Focus): Disengage + Dodge as one Bonus Action
  const patientDefense = () => {
    if (fUsed >= fMax) return;
    if (linkedToken) {
      if (!spendTurn('bonus')) return;
      turnAction(linkedToken.id, 'disengage');
      turnAction(linkedToken.id, 'dodge');
    }
    spendFocus();
  };

  // Circle of the Old Ways — Wood Wose (SRD-independent local subclass text): 1 Wild Shape, Bonus Action (or while
  // casting Shillelagh), 10 minutes. The effect itself (Bark Bulwark AC, Oaken Resolve, Rampant Growth temp HP at the
  // start of each turn, level 6/10/14 upgrades) is built by woodWoseEffect() and runs on the server.
  const woodTok = room?.tokens.find((t) => t.id === draft.tokenId);
  const isOldWays = !!oldWaysClass(draft);
  const woseEffect = woodTok?.effects?.find((e) => e.name === WOOD_WOSE);
  const woseActive = !!woseEffect;
  function toggleWoodWose() {
    if (!woodTok) return;
    if (woseEffect) {
      send({ t: 'removeEffect', tokenId: woodTok.id, effectId: woseEffect.id }); // dismiss early
      return;
    }
    if (wsUsed >= wsMax) return;
    if (!spendTurn('bonus')) return;
    spendWildShape(wsUsed + 1);
    activateWoodWose({ ...draft, wildShapeUsed: wsUsed + 1 });
  }

  const activeSerum = linkedToken?.effects?.find((e) => e.name.startsWith('Serum: '));
  const SERUM_DEFS: Record<'ferocity' | 'monstrosity' | 'reconstruction', { label: string; note: string }> = {
    ferocity: {
      label: 'Ferocity',
      note:
        'Bỏ qua Difficult Terrain. Khi trúng đòn cận chiến/không vũ khí, kích hoạt thêm mastery Cleave ' +
        '(đánh thêm 1 kẻ trong 5 ft mục tiêu) — Serum chưa tự bật Cleave và bỏ qua địa hình, tự áp dụng tay (vũ khí đã chọn mastery Cleave thì vẫn chạy bình thường).',
    },
    monstrosity: {
      label: 'Monstrosity',
      note:
        'Reach +5 ft; nếu nhỏ hơn Large thì coi như Large. 1 lần/lượt khi trượt đòn STR: có thể cộng Rage ' +
        `Damage bonus (+${rBonus}) vào roll đó — app chưa tự động hoá phần cộng ngược này, tự áp dụng tay.`,
    },
    reconstruction: {
      label: 'Reconstruction',
      note:
        'Khi tiêm & đầu mỗi lượt của bạn: tự tiêu 1 Hit Die, hồi HP = tung + CON mod (không tự chuyển phần ' +
        'dư thành HP tạm). Ngưng lặng lẽ nếu hết Hit Die.',
    },
  };
  function pickSerum(kind: keyof typeof SERUM_DEFS) {
    if (!linkedToken) return;
    const def = SERUM_DEFS[kind];
    if (activeSerum?.name === `Serum: ${def.label}`) return;
    // The first pick (entering Rage) is free; switching serum afterward costs a Bonus Action.
    if (activeSerum && !spendTurn('bonus')) return;
    if (activeSerum) send({ t: 'removeEffect', tokenId: linkedToken.id, effectId: activeSerum.id });
    send({
      t: 'applyEffect',
      targetTokenId: linkedToken.id,
      effect: {
        id: '',
        name: `Serum: ${def.label}`,
        sourceSheetId: draft.id,
        note: def.note,
        ...(kind === 'reconstruction' ? { hitDieHeal: { die: classDefaults('barbarian')?.hitDie ?? 12 } } : {}),
      },
    });
  }

  function toggleRage() {
    if (draft.raging) {
      if (linkedToken && activeSerum) send({ t: 'removeEffect', tokenId: linkedToken.id, effectId: activeSerum.id });
      return set({ raging: false, ...(countersOnRage(draft, false) ?? {}) });
    }
    if (!spendTurn('bonus')) return; // entering a Rage is a Bonus Action
    // counters that build during a Rage (Mass) start over
    const counters = countersOnRage(draft, true) ?? {};
    set(rUsed < rMax ? { raging: true, rageUsed: rUsed + 1, ...counters } : { raging: true, ...counters });
  }

  const hasQuickActions = bl > 0 || ml > 0 || wl > 0 || dl > 0 || rl > 0 || hasBoomingBlade || sorcererLevel(draft) > 0 || wizardLevel(draft) > 0;

  return (
    <div className="cf-block">
      {hasQuickActions && (
      <div className="cf-quick">
      {bl > 0 && (
        <div className="cf-auto">
          <button className={`cf-btn ${draft.raging ? 'on' : ''}`} onClick={toggleRage}>
            🔥{' '}
            {draft.raging
              ? `Đang Rage — +${rBonus} dmg cận chiến · kháng đâm/chém/đập · lợi thế STR`
              : 'Vào Rage'}
          </button>
          <span className="cf-label">Rage charge:</span>
          <FocusPips max={rMax} used={rUsed} onChange={(u) => set({ rageUsed: u })} />
          <StrikeChips draft={draft} commit={commit} kind="brutal" />
          <FeatureCounters draft={draft} set={set} />
        </div>
      )}

      {bl > 0 && draft.raging && isExperimentBarbarian(draft) && (
        <div className="cf-auto">
          <span className="cf-label">Volatile Serum:</span>
          {(Object.keys(SERUM_DEFS) as (keyof typeof SERUM_DEFS)[]).map((kind) => (
            <button
              key={kind}
              className={`cf-btn ${activeSerum?.name === `Serum: ${SERUM_DEFS[kind].label}` ? 'on' : ''}`}
              title={SERUM_DEFS[kind].note}
              onClick={() => pickSerum(kind)}
            >
              {SERUM_DEFS[kind].label}
            </button>
          ))}
        </div>
      )}

      {ml > 0 && (
        <div className="cf-auto cf-monk">
          <span className="cf-btn static">🥋 Martial Arts die: {martialArtsDie(draft)}</span>
          {fMax > 0 && (
            <>
              <span className="cf-label">Focus:</span>
              <FocusPips max={fMax} used={fUsed} onChange={(u) => set({ focusUsed: u })} />
              <button
                className={`cf-btn ${flurryActive ? 'on' : ''}`}
                disabled={fUsed >= fMax || flurryActive}
                onClick={spendFlurry}
                title="Nâng Đánh không vũ khí (Bonus Action) trong danh sách Action bên dưới lên 2 đòn (3 từ cấp 10), thay vì 1 đòn miễn phí"
              >
                {flurryActive ? '✓ Flurry đang bật' : 'Flurry of Blows −1'}
              </button>
              <button className="cf-btn" disabled={fUsed >= fMax} onClick={patientDefense}
                title="Bonus Action: Disengage + Dodge (tự gắn lên token)">
                Patient Defense −1
              </button>
              <button className="cf-btn" disabled={fUsed >= fMax} onClick={stepOfTheWind}
                title="Bonus Action: Dash (+tốc độ di chuyển lượt này) + Disengage; nhảy xa gấp đôi (tự nhớ)">
                Step of the Wind −1
              </button>
              {ml >= 5 && (
                <button
                  className="cf-btn"
                  disabled={fUsed >= fMax}
                  onClick={() => spendFocus()}
                  title="Khi trúng đòn: mục tiêu save CON hoặc Stunned — DM/hệ thống roll save qua panel Hiệu ứng"
                >
                  Stunning Strike −1 (DC {monkDc(draft)})
                </button>
              )}
            </>
          )}
        </div>
      )}

      {wl > 0 && (
        <div className="cf-auto">
          <span className="hint">
            Pact Magic: quản lý ô phép, spell save DC & spell attack ở tab <strong>Phép</strong> (tự
            theo cấp Warlock). Invocations / Mystic Arcanum: xem danh sách dưới.
          </span>
        </div>
      )}

      {dl > 0 && (
        <div className="cf-auto">
          {wsMax > 0 ? (
            <>
              <span className="cf-label">Wild Shape:</span>
              <FocusPips max={wsMax} used={wsUsed} onChange={(u) => set({ wildShapeUsed: u })} />
              <button
                className="cf-btn"
                disabled={wsUsed >= wsMax}
                onClick={() => {
                  if (!spendTurn('bonus')) return;
                  spendWildShape(Math.min(wsMax, wsUsed + 1));
                }}
                title="Dùng 1 lần Wild Shape (hồi 1 khi nghỉ ngắn, hết khi nghỉ dài)"
              >
                Wild Shape −1{circletHp > 0 ? ` (+${circletHp} HP tạm)` : ''}
              </button>
              {isOldWays && (
                <button
                  className={`cf-btn ${woseActive ? 'on' : ''}`}
                  disabled={(!woseActive && wsUsed >= wsMax) || !woodTok}
                  onClick={toggleWoodWose}
                  title={
                    woseActive
                      ? 'Bấm để tắt Wood Wose (tự tắt khi hết 10 phút, về 0 HP hoặc mất khả năng hành động)'
                      : 'Bonus Action (hoặc khi đúc Shillelagh — lúc đó hỏi luôn): tốn 1 Wild Shape → AC = 10 + DEX + WIS (không giáp), HP tạm = WIS + PB (và mỗi đầu lượt), lợi thế save STR/CON, 10 phút'
                  }
                >
                  🌳 Wood Wose {woseActive ? '— ĐANG BẬT (bấm để tắt)' : '(−1 Wild Shape)'}
                </button>
              )}
              <WildShapePanel
                draft={draft}
                commit={commit}
                token={linkedToken}
                spendBonus={() => spendTurn('bonus')}
                extraTempHp={circletHp}
              />
            </>
          ) : (
            <span className="hint">Wild Shape từ cấp Druid 2.</span>
          )}
          <span className="hint">
            Phép: tab <strong>Phép</strong> (full caster WIS — ô phép, DC, spell attack tự tính).
          </span>
        </div>
      )}

      {sorcererLevel(draft) > 0 && (
        <SorcererPanel draft={draft} commit={commit} token={linkedToken} spendBonus={() => spendTurn('bonus')} />
      )}

      {wizardLevel(draft) > 0 && <ArcaneRecoveryPanel draft={draft} commit={commit} />}

      {rl > 0 && (
        <div className="cf-auto">
          <button
            className={`cf-btn ${draft.sneakAttackArmed ? 'on' : ''}`}
            disabled={!draft.sneakAttackArmed && sneakSpent}
            title={sneakSpent ? 'Sneak Attack đã dùng lượt này (1 lần mỗi lượt) — bật lại được từ lượt sau' : undefined}
            onClick={() => set({ sneakAttackArmed: !draft.sneakAttackArmed })}
          >
            ⚔ Sneak Attack {draft.sneakAttackArmed ? `— SẴN SÀNG (+${sneakDice}d6)` : sneakSpent ? '(đã dùng lượt này)' : `(+${sneakDice}d6)`}
          </button>
          <span className="hint">
            Gạt trước khi tung đòn finesse/tầm xa; tự cộng vào damage rồi tự tắt. Cunning Action:
            Bonus Action Dash / Disengage / Hide.
          </span>
          <StrikeChips draft={draft} commit={commit} kind="cunning" />
          <SneakStealChips draft={draft} commit={commit} />
        </div>
      )}

      {hasBoomingBlade && (
        <div className="cf-auto">
          <button
            className={`cf-btn ${draft.boomingBladeArmed ? 'on' : ''}`}
            onClick={() => set({ boomingBladeArmed: !draft.boomingBladeArmed })}
          >
            💥 Booming Blade{' '}
            {draft.boomingBladeArmed ? `— SẴN SÀNG (+${boomingBladeTier}d8)` : `(+${boomingBladeTier}d8)`}
          </button>
          <span className="hint">
            Gạt trước khi tung đòn vũ khí cận chiến; tự cộng Thunder vào damage rồi tự tắt. Nếu
            mục tiêu tự di chuyển trước lượt kế của bạn, app tự gây thêm đúng số dice đó 1 lần khi
            mục tiêu bị kéo trên bản đồ.
          </span>
        </div>
      )}
      </div>
      )}

      {feats.length > 0 && (
        <details className="class-features">
          <summary>
            📖 Class features
            <span className="cf-count">{feats.length}</span>
            {rl > 0 && <em> · Rogue {rl}</em>}
            {bl > 0 && <em> · Barbarian {bl}</em>}
            {ml > 0 && <em> · Monk {ml}</em>}
            {wl > 0 && <em> · Warlock {wl}</em>}
            {dl > 0 && <em> · Druid {dl}</em>}
            {sorcererLevel(draft) > 0 && <em> · Sorcerer {sorcererLevel(draft)}</em>}
            {wizardLevel(draft) > 0 && <em> · Wizard {wizardLevel(draft)}</em>}
          </summary>
          <div className="cf-list">
            {feats.map((f) => (
              <div key={f.id} className="cf-row">
                <span className="cf-lvl">L{f.level}</span>
                <span className="cf-body">
                  <FoldedFeatureText
                    name={f.name}
                    description={f.description}
                    tag={
                      (f.passive || f.actions || f.automation || f.choices) && (
                        <em className="cf-auto-tag" title="App tự áp năng lực này">
                          {' '}
                          ⚙ tự động
                        </em>
                      )
                    }
                  />
                  {f.id.endsWith('-fighting-style') && <FightingStylePick featureId={f.id} draft={draft} commit={commit} />}
                  {/* one shared list even with two classes that give Weapon Mastery: shown on the first */}
                  {f.id.endsWith('-weapon-mastery') && feats.find((x) => x.id.endsWith('-weapon-mastery')) === f && (
                    <WeaponMasteryChoose draft={draft} commit={commit} />
                  )}
                  {f.choices && (
                    <select
                      className="cf-choice"
                      value={draft.featureChoices?.[f.id] ?? ''}
                      title="Chọn lựa chọn của năng lực này — app áp cơ chế của lựa chọn đó"
                      onChange={(e) =>
                        commit({ ...draft, featureChoices: { ...(draft.featureChoices ?? {}), [f.id]: e.target.value } })
                      }
                    >
                      <option value="">— chọn —</option>
                      {f.choices.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  )}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/** Reset subclass-feature use pools that recharge on the given rest. */
export function withSubclassRest(sheet: CharacterSheet, kind: 'short' | 'long'): CharacterSheet {
  const used = { ...(sheet.subclassUses ?? {}) };
  let changed = false;
  for (const f of [...derivedSubclassFeatures(sheet, SUBCLASS_DEFS), ...featFeatureDefs(sheet)]) {
    if (!f.uses || !used[f.id]) continue;
    const allBack =
      kind === 'long' || f.uses.recharge === 'short' || (f.uses.shortFrom != null && f.class && classLevelOf(sheet, f.class) >= f.uses.shortFrom);
    if (allBack) {
      delete used[f.id];
      changed = true;
    } else if (f.uses.recharge === 'shortOne') {
      used[f.id] = Math.max(0, used[f.id] - 1);
      changed = true;
    }
  }
  return changed ? { ...sheet, subclassUses: used } : sheet;
}

/** Hit dice per die size; on a short rest the player spends one to roll + CON and heal. */
function HitDice({ draft }: { draft: CharacterSheet }) {
  const send = useStore((s) => s.send);
  const pools = hitDicePools(draft);
  if (pools.length === 0) return null;
  return (
    <div className="hit-dice">
      <span className="hd-label" title="Nghỉ dài: hồi tối đa một nửa tổng số Hit Dice (làm tròn xuống, tối thiểu 1)">
        Hit Dice
      </span>
      {pools.map((p) => (
        <span key={p.die} className="hd-pool">
          <strong>
            d{p.die} {p.left}/{p.max}
          </strong>
          <button
            className="roll-btn"
            disabled={p.left <= 0 || draft.currentHp >= draft.maxHp}
            title="Dùng 1 Hit Die: tung dX + CON và hồi máu (nghỉ ngắn)"
            onClick={() => send({ t: 'spendHitDie', sheetId: draft.id, die: p.die })}
          >
            ♥ dùng
          </button>
        </span>
      ))}
    </div>
  );
}

/** Reset species-trait use pools that recharge on the given rest. */
export function withSpeciesRest(sheet: CharacterSheet, kind: 'short' | 'long'): CharacterSheet {
  const def = findSpecies(SPECIES_DEFS, sheet.species);
  if (!def) return sheet;
  const used = { ...(sheet.speciesUses ?? {}) };
  let changed = false;
  for (const f of derivedSpeciesFeatures(sheet, def)) {
    if (f.uses && (kind === 'long' || f.uses.recharge === 'short') && used[f.id]) {
      delete used[f.id];
      changed = true;
    }
  }
  return changed ? { ...sheet, speciesUses: used } : sheet;
}

/** Racial traits of the chosen species (from the local species data), with use trackers. */
function SpeciesFeatures({ draft, commit }: EditorCtx) {
  const def = findSpecies(SPECIES_DEFS, draft.species);
  if (!def) return null;
  const feats = derivedSpeciesFeatures(draft, def);
  const used = draft.speciesUses ?? {};
  const setUse = (id: string, n: number) =>
    commit({ ...draft, speciesUses: { ...used, [id]: Math.max(0, n) } });
  const meta = [
    def.creatureType,
    def.size,
    `Speed ${def.speed} ft`,
    def.movement,
    def.darkvision ? `Darkvision ${def.darkvision} ft` : null,
  ].filter(Boolean);

  return (
    <details className="class-features species-features">
      <summary>
        🧬 Species — {def.name}
        {def.blurb ? ` (${def.blurb})` : ''}
      </summary>
      <p className="hint">{meta.join(' · ')}</p>
      {(def.spells?.length ?? 0) > 0 && (
        <label className="sf-ability">
          Chỉ số ra phép của species
          <select
            value={draft.speciesSpellAbility ?? draft.spellcastingAbility ?? 'wis'}
            onChange={(e) => {
              const a = e.target.value as (typeof SPECIES_SPELL_ABILITIES)[number];
              commit({ ...draft, speciesSpellAbility: a, spellcastingAbility: draft.spellcastingAbility ?? a });
            }}
          >
            {SPECIES_SPELL_ABILITIES.map((a) => (
              <option key={a} value={a}>
                {a.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="cf-list">
        {feats.map((f) => {
          const max = f.uses ? speciesUsesMax(f.uses.max, draft) : 0;
          const u = Math.min(used[f.id] ?? 0, max);
          return (
            <div key={f.id} className="cf-row">
              <span className="cf-lvl">{f.level && f.level > 1 ? `L${f.level}` : '•'}</span>
              <span className="cf-body">
                <FoldedFeatureText name={f.name} description={f.description} />
                {f.uses && f.actions?.length ? (
                  <span className="cf-uses">
                    <em>nút bấm + số lần dùng ở mục năng lực bên dưới</em>
                  </span>
                ) : f.uses && (
                  <span className="cf-uses">
                    <FocusPips max={max} used={u} onChange={(n) => setUse(f.id, n)} />
                    <em>hồi khi nghỉ {f.uses.recharge === 'short' ? 'ngắn' : 'dài'}</em>
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </details>
  );
}

/**
 * Chosen background's granted Origin Feat + reference info (skills/tools/equipment/story
 * threads), plus a teaser for its paired Thread of Fate. Read-only — the feat itself already
 * lives (editable) in the Feats tab via `applyBackground`; this is just the "why". Only the
 * thread's name + one-line goal are shown here (never the touchpoints — those are DM-only
 * spoilers, see the Lore Book's "🧵 Fate Weaving" tab).
 */
function BackgroundFeatures({ draft }: { draft: CharacterSheet }) {
  const def = findBackground(BACKGROUND_DEFS, draft.background);
  if (!def) return null;
  return (
    <details className="class-features background-features">
      <summary>📜 Background — {def.name}</summary>
      <p className="hint">Chỉ số: {def.abilityScores}</p>
      <div className="cf-list">
        <div className="cf-row">
          <span className="cf-lvl">•</span>
          <span className="cf-body">
            <FoldedFeatureText name={def.featName} description={def.featText} />
          </span>
        </div>
      </div>
      {def.toolOrLanguage && <p className="hint">Thành thạo: {def.toolOrLanguage}</p>}
      <p className="hint">
        Trang bị: (A) {def.equipmentA} — hoặc (B) {def.equipmentB}
      </p>
      {def.threadOfFate && (
        <p className="hint">
          🧵 Thread of Fate: <b>{def.threadOfFate}</b>
          {def.threadGoal ? ` — ${def.threadGoal}` : ''}
        </p>
      )}
      {(def.storyThreads?.length ?? 0) > 0 && (
        <details>
          <summary>Gợi ý cốt truyện (1d6)</summary>
          <ul className="bg-flavor-list">
            {def.storyThreads!.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
      {(def.trinkets?.length ?? 0) > 0 && (
        <details>
          <summary>Vật kỷ niệm khởi đầu (1d6)</summary>
          <ul className="bg-flavor-list">
            {def.trinkets!.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
    </details>
  );
}

const FIGHTING_STYLES = SRD_FEATS_DRAFT.filter((x) => x.category === 'fighting-style');
const isStyleFeat = (name: string) => FIGHTING_STYLES.some((x) => x.name.toLowerCase() === name.trim().toLowerCase());

/** The Fighting Style feature's pick: puts the chosen Fighting Style feat on the sheet (swapping the old one). */
function FightingStylePick({ featureId, draft, commit }: EditorCtx & { featureId: string }) {
  // the feat this feature gave, else one the player added by hand from the Feat tab
  const mine = draft.feats.find((x) => x.fromFeature === featureId) ?? draft.feats.find((x) => !x.fromFeature && !x.fromBackground && isStyleFeat(x.name));
  const cur = mine ? FIGHTING_STYLES.find((x) => x.name.toLowerCase() === mine.name.trim().toLowerCase()) : undefined;
  return (
    <select
      className={`cf-choice ${cur ? '' : 'need'}`}
      value={cur?.id ?? ''}
      title="Chọn Fighting Style — app thêm feat đó vào tab Feat và tự áp cơ chế"
      onChange={(e) => {
        const def = FIGHTING_STYLES.find((x) => x.id === e.target.value);
        const rest = draft.feats.filter((x) => x !== mine);
        commit({
          ...draft,
          feats: def ? [...rest, { id: nanoIdish(), name: def.name, description: def.guidance, fromFeature: featureId }] : rest,
        });
      }}
    >
      <option value="">— chọn Fighting Style —</option>
      {FIGHTING_STYLES.map((x) => {
        // a style can't be taken twice: one already on the sheet from elsewhere is greyed out
        const taken = x !== cur && draft.feats.some((f) => f !== mine && f.name.trim().toLowerCase() === x.name.toLowerCase());
        return (
          <option key={x.id} value={x.id} title={taken ? 'Đã có từ nguồn khác (không lấy trùng)' : x.guidance} disabled={taken}>
            {x.name}
            {taken ? ' (đã có)' : ''}
          </option>
        );
      })}
    </select>
  );
}

/**
 * Weapon Mastery: pick the weapon kinds (as many as the class table allows), with what each one's
 * mastery does. Weapons need not be in the pack (2024 rule: kinds you're proficient with).
 */
function WeaponMasteryChoose({ draft, commit }: EditorCtx) {
  const slots = masterySlots(draft);
  const chosen = draft.weaponMasteries ?? [];
  const weapons = allWeapons();
  const full = chosen.length >= slots;
  const set = (next: string[]) => commit({ ...draft, weaponMasteries: next });
  return (
    <div className="wm-choose">
      <div className="wm-head">
        Weapon Mastery: <b>{chosen.length}/{slots}</b> loại vũ khí
        {chosen.length > slots && <span className="wm-over"> · vượt {chosen.length - slots}, bỏ bớt</span>}
      </div>
      {chosen.map((k) => {
        const w = weaponByKind(k);
        return (
          <div key={k} className="wm-row" title={w ? MASTERY_VI[w.mastery].text : ''}>
            <span>
              <b>{w?.name ?? k}</b> · {w ? MASTERY_VI[w.mastery].name : '?'}
              {w?.note ? <em> ({w.note})</em> : null}
              {w && <small> {MASTERY_VI[w.mastery].text}</small>}
            </span>
            <button className="link" title="Bỏ" onClick={() => set(chosen.filter((x) => x !== k))}>
              ✕
            </button>
          </div>
        );
      })}
      {!full && (
        <select className="cf-choice need" value="" onChange={(e) => e.target.value && set([...chosen, e.target.value])}>
          <option value="">+ chọn vũ khí (còn {slots - chosen.length})</option>
          {weapons
            .filter((w) => !chosen.includes(w.kind))
            .map((w) => (
              <option key={w.kind} value={w.kind} title={MASTERY_VI[w.mastery].text}>
                {w.name} · {MASTERY_VI[w.mastery].name}
                {w.note ? ` (${w.note})` : ''}
              </option>
            ))}
        </select>
      )}
    </div>
  );
}

/** Descriptions longer than this fold to two lines (shorter ones read fine inline). */
const FOLD_AT = 160;

/**
 * A feature's name + description for the reference lists (class / species): a long description
 * folds to two lines — the full text pops up on hovering the name, and a click on the text opens
 * it in place. Short descriptions show as they are.
 */
function FoldedFeatureText({ name, description, tag }: { name: string; description?: string; tag?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const text = description ?? '';
  const long = text.length > FOLD_AT;
  return (
    <>
      <HoverPop content={long && !open ? text : null}>
        <strong className={long ? 'cf-name has-pop' : 'cf-name'}>{name}.</strong>
      </HoverPop>
      {tag}{' '}
      {long ? (
        <span
          className={`cf-desc ${open ? 'open' : 'folded'}`}
          title={open ? 'Bấm để thu gọn' : 'Bấm để xem đầy đủ (hoặc rê chuột vào tên)'}
          onClick={() => setOpen((o) => !o)}
        >
          {text}
        </span>
      ) : (
        text
      )}
    </>
  );
}

/**
 * A feature with buttons or pickable options: the row keeps only the text common to all options
 * (two lines, click to read the whole description); each option's own rules go to the hover
 * pop-up on its chip (`info(label)`). Without options the description shows as before.
 */
function OptionFeatureText({ f, children }: { f: SubclassFeatureDef; children: (info: (label: string) => string | undefined) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const labels = [...(f.actions ?? []).map((a) => a.label), ...(f.pickOptions ?? []).map((a) => a.label)];
  if (!labels.length) return <>{f.description}{children(() => undefined)}</>;
  const opts = [...(f.actions ?? []), ...(f.pickOptions ?? [])];
  const split = splitOptionText(f.description, labels);
  const found = Object.keys(split.byLabel).length > 0;
  // an option's own `desc`, else its piece of the description, else the whole description
  const info = (label: string) => opts.find((a) => a.label === label)?.desc ?? split.byLabel[label] ?? f.description;
  const short = found ? split.rest : f.description;
  return (
    <>
      <span
        className={`cf-desc ${open ? 'open' : 'folded'}`}
        title={open ? 'Bấm để thu gọn' : 'Bấm để xem đầy đủ; rê chuột vào từng nút để xem chi tiết lựa chọn đó'}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? f.description : short || 'ⓘ chi tiết'}
      </span>
      {children(info)}
    </>
  );
}

/**
 * A feature that teaches only some of its options: tick which ones the character knows. A learned
 * option stays learned (the server keeps it too); only the DM can untick one to fix a mistake.
 */
function FeaturePicker({ f, draft, commit, info }: EditorCtx & { f: SubclassFeatureDef; info?: (label: string) => string | undefined }) {
  const isDm = useStore((s) => s.isDm());
  const max = pickCount(f, draft);
  const picked = (draft.featurePicks?.[f.id] ?? []).filter((l) => f.pickOptions!.some((a) => a.label === l));
  const known = picked.slice(0, max);
  const toggle = (label: string) => {
    const learned = known.includes(label);
    if (learned && !isDm) return;
    if (!learned && !isDm && !window.confirm(`Học "${label}" cho ${f.name}?
Đã chọn thì không bỏ được (chỉ DM đổi lại).`)) return;
    const next = learned ? known.filter((l) => l !== label) : [...known, label];
    commit({ ...draft, featurePicks: { ...(draft.featurePicks ?? {}), [f.id]: next } });
  };
  return (
    <span className={`cf-picks ${known.length < max ? 'need' : ''}`}>
      <em>
        Đã chọn {known.length}/{max}
        {known.length < max ? ' — chọn thêm' : ''}
        {isDm ? '' : ' (chọn rồi là cố định)'}:
      </em>
      {f.pickOptions!.map((a) => {
        const on = known.includes(a.label);
        const locked = on && !isDm;
        return (
          <HoverPop key={a.label} content={info?.(a.label) || (locked ? 'Đã học — chỉ DM bỏ được' : null)}>
            <label className={`chk ${on ? 'on' : ''}`}>
              <input type="checkbox" checked={on} disabled={locked || (!on && known.length >= max)} onChange={() => toggle(a.label)} /> {a.label}
              {locked ? ' 🔒' : ''}
            </label>
          </HoverPop>
        );
      })}
    </span>
  );
}

const RECHARGE_VI: Record<string, string> = {
  short: 'hồi khi nghỉ ngắn',
  long: 'hồi khi nghỉ dài',
  shortOne: 'nghỉ ngắn hồi 1, nghỉ dài hồi hết',
};

/** The feature whose use pool a pool-less feature spends: its `usesFrom` id, or — for a subclass's
 *  "Channel Divinity" options — the same class's Channel Divinity feature. */
function sharedPoolOf<F extends { id: string; name: string; class: string; uses?: unknown; usesFrom?: string }>(f: F, all: F[]): F | undefined {
  if (f.usesFrom) return all.find((x) => x.id === f.usesFrom && x.uses);
  if (!/^channel divinity/i.test(f.name)) return undefined;
  return all.find((x) => x !== f && x.uses && x.class === f.class && /^channel divinity/i.test(x.name));
}

/** Subclass features, from the DM's local subclass data file. Separate from class features. */
function SubclassFeatures({ draft, commit, targetId }: EditorCtx & { targetId?: string }) {
  // subclass features + local feats that carry buttons / uses (setting feats…)
  // base-class features (no subclass tag) already sit in "Class features" — only their buttons / pools show here
  const feats = [...derivedSubclassFeatures(draft, SUBCLASS_DEFS), ...featFeatureDefs(draft).filter((f) => f.subclass || f.actions || f.uses)];
  if (feats.length === 0) return null;
  const used = draft.subclassUses ?? {};
  const setUse = (id: string, n: number) =>
    commit({ ...draft, subclassUses: { ...used, [id]: Math.max(0, n) } });

  return (
    <details className="class-features subclass-features">
      <summary>
        ✦ Subclass & feat
        <span className="cf-count">{feats.length}</span>
      </summary>
      <div className="cf-list">
        {feats.map((f) => {
          // A subclass's Channel Divinity options have no pool of their own: they spend the class's
          // Channel Divinity uses (`usesFrom`, or by name for any "Channel Divinity" feature).
          const pool = f.uses ? f : sharedPoolOf(f, feats);
          const max = pool?.uses ? subclassUsesMax(pool.uses.max, draft) : 0;
          const u = pool ? Math.min(used[pool.id] ?? 0, max) : 0;
          return (
            <div key={f.id} className="cf-row">
              <span className="cf-lvl">L{f.level}</span>
              <span className="cf-body">
                <strong>{f.name}.</strong> <OptionFeatureText f={f}>{(info) => (<>
                {f.pickOptions && <FeaturePicker f={f} draft={draft} commit={commit} info={info} />}
                {f.uses && (
                  <span className="cf-uses">
                    <FocusPips max={max} used={u} onChange={(n) => setUse(f.id, n)} />
                    <em>{RECHARGE_VI[f.uses.recharge] ?? 'hồi khi nghỉ dài'}</em>
                  </span>
                )}
                {f.counter && <FeatureCounters draft={draft} set={(p) => commit({ ...draft, ...p })} only={f.id} />}
                {!f.uses && pool && f.actions?.length ? (
                  <span className="cf-uses">
                    <em>
                      mỗi lần dùng tốn 1 lượt {pool.name} (còn {Math.max(0, max - u)}/{max})
                    </em>
                  </span>
                ) : null}
                {f.actions && f.actions.length > 0 && (
                  <FeatureActions
                    info={(a) => info(a.label)}
                    sheet={draft}
                    classKey={f.class}
                    featureName={f.name}
                    actions={f.actions}
                    targetId={targetId}
                    setForm={(form) => commit({ ...draft, activeForm: form ?? null })}
                    onWeaponFired={() => {
                      if (!(draft.featureRidersArmed ?? []).length && !draft.damageRiders.some((r) => r.once && r.enabled)) return;
                      commit({
                        ...draft,
                        featureRidersArmed: [],
                        damageRiders: draft.damageRiders.map((r) => (r.once && r.enabled ? { ...r, enabled: false } : r)),
                      });
                    }}
                    spendUse={
                      pool
                        ? (n = 1, extra = {}) => {
                            if (u + n > max && !window.confirm(`${pool.name}: không đủ lượt dùng (còn ${Math.max(0, max - u)}). Vẫn dùng?`)) return false;
                            commit({ ...draft, ...extra, subclassUses: { ...used, [pool.id]: Math.min(max, u + n) } });
                            return true;
                          }
                        : undefined
                    }
                    patch={(p) => commit({ ...draft, ...p })}
                    usesLeft={pool ? Math.max(0, max - u) : undefined}
                  />
                )}
                </>)}</OptionFeatureText>
              </span>
            </div>
          );
        })}
      </div>
    </details>
  );
}

function Pips({ max, used, onChange }: { max: number; used: number; onChange: (u: number) => void }) {
  if (max > 12) {
    return (
      <span className="pips">
        <button className="link" onClick={() => onChange(used - 1)}>
          −
        </button>
        {max - used}/{max}
        <button className="link" onClick={() => onChange(used + 1)}>
          +
        </button>
      </span>
    );
  }
  return (
    <span className="pips">
      {Array.from({ length: max }, (_, i) => (
        <button
          key={i}
          className={`pip ${i < max - used ? 'full' : ''}`}
          title={i < max - used ? 'còn' : 'đã dùng'}
          onClick={() => onChange(i < max - used ? max - i : max - i - 1)}
        />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------- Feats / Abilities */

/** A token on the players' side (linked to a character sheet, or controlled by a player). */
function playerSideToken(t: Token, sheets: CharacterSheet[]): boolean {
  return isPartySide(t, sheets);
}

/** Conditions that stop a creature from acting (and switch off features like Danger Sense). */
function tokenIncapacitated(t: Token | undefined | null): boolean {
  return (t?.effects ?? []).some((e) => e.condition && ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].includes(e.condition));
}

function SkillsTab({ draft, commit }: EditorCtx) {
  const rollDice = useStore((s) => s.rollDice);
  const removeEffect = useStore((s) => s.removeEffect);
  const myToken = useStore((s) => s.room?.tokens ?? []).find((t) => t.id === draft.tokenId);
  const [rollMode, setRollMode] = useState<RollMode>('normal');

  function rollSkill(sk: string, bonus: number) {
    const gb = pendingRollBonus(myToken, 'check');
    // Poisoned / Frightened: disadvantage on ability checks
    const cond = conditionRollMode(tokenConditions(myToken), 'check');
    // the moon in the sky (Stealth advantage, Perception disadvantage…)
    const moonMode = moonCheckMode(useStore.getState().room?.moon?.key, sk, { sheet: draft });
    if (moonMode) cond.reasons.push(moonMode.why);
    const moonBonus = moonCheckBonus(useStore.getState().room?.moon?.key, sk, { sheet: draft });
    if (moonBonus) cond.reasons.push(moonBonus.why);
    const skillDis = (myToken?.effects ?? []).filter((e) => e.checkDisadvantage?.includes(sk.toLowerCase()));
    skillDis.forEach((e) => cond.reasons.push(`${e.name}: bất lợi`));
    const mode = combineRollModes(combineRollModes(combineRollModes(rollMode, cond.mode), moonMode?.mode ?? 'normal'), skillDis.length ? 'disadvantage' : 'normal');
    const modeTag = (mode === 'advantage' ? ' (lợi thế)' : mode === 'disadvantage' ? ' (bất lợi)' : '') + (cond.reasons.length ? ` · ${cond.reasons.join(', ')}` : '');
    let notation = d20Check(bonus + (moonBonus?.amount ?? 0), mode);
    let extra = '';
    if (gb) {
      notation = `${notation}+${gb.dice}`;
      extra = ` +${gb.dice} (${gb.name})`;
    }
    // Reliable Talent (a proficient skill's d20 is at least 10), Indomitable Might (STR total ≥ STR score)
    const floor = passiveCheckFloor(draft, SKILLS[sk], { proficient: draft.skillProficiencies.includes(sk) || draft.skillExpertise.includes(sk) });
    rollDice(`${draft.name} · ${SKILL_LABEL_VI[sk] ?? sk}${modeTag}${extra}`, notation, {
      d20Min: floor.d20Min,
      totalMin: floor.totalMin,
      floorWhy: floor.why.join(', ') || undefined,
    });
    if (gb && draft.tokenId) removeEffect(draft.tokenId, gb.id);
  }

  function toggle(list: 'skillProficiencies' | 'skillExpertise', sk: string, on: boolean) {
    let prof = new Set(draft.skillProficiencies);
    let exp = new Set(draft.skillExpertise);
    if (list === 'skillProficiencies') {
      if (on) prof.add(sk);
      else {
        prof.delete(sk);
        exp.delete(sk); // no expertise without proficiency
      }
    } else {
      if (on) {
        exp.add(sk);
        prof.add(sk); // expertise implies proficiency
      } else exp.delete(sk);
    }
    commit({ ...draft, skillProficiencies: [...prof], skillExpertise: [...exp] });
  }

  // the moon's flat bonus counts for passive Perception too (a blizzard: −10)
  const moonPerc = moonCheckBonus(useStore.getState().room?.moon?.key, 'perception', { sheet: draft });
  const perceptionPassive = 10 + skillBonus(draft, 'perception') + (moonPerc?.amount ?? 0);
  const jump = jumpDistances(draft);

  return (
    <div className="skills-tab" onContextMenu={d20MenuHandler(rollMode, setRollMode)}>
      <div className="st-head">
        <RollModeToggle mode={rollMode} onChange={setRollMode} />
        <span className="hint">Quan sát bị động: {perceptionPassive}</span>
        <span
          className="hint"
          title={`Có đà chạy 10 ft; đứng tại chỗ thì một nửa.${jump.why.length ? ` ×${jump.multiplier} (${jump.why.join(', ')})` : ''}`}
        >
          · Nhảy xa {jump.long} ft, cao {jump.high} ft{jump.why.length ? ` (×${jump.multiplier})` : ''}
        </span>
      </div>
      <table className="skill-table">
        <thead>
          <tr>
            <th />
            <th title="Thành thạo">TT</th>
            <th title="Tinh thông (x2 thành thạo)">TT×2</th>
            <th>Kỹ năng</th>
            <th>Bonus</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(SKILLS).map(([sk, ability]) => {
            const prof = draft.skillProficiencies.includes(sk);
            const exp = draft.skillExpertise.includes(sk);
            const bonus = skillBonus(draft, sk);
            const notes = passiveSkillNotes(draft, sk);
            return (
              <tr key={sk}>
                <td className="st-abil">{ABILITY_LABEL[ability]}</td>
                <td>
                  <input
                    type="checkbox"
                    checked={prof}
                    onChange={(e) => toggle('skillProficiencies', sk, e.target.checked)}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={exp}
                    onChange={(e) => toggle('skillExpertise', sk, e.target.checked)}
                  />
                </td>
                <td className="st-name">
                  {SKILL_LABEL_VI[sk] ?? sk} <span className="st-en">{sk}</span>
                  {notes.length > 0 && (
                    <span className="st-adv-note" title={`Lợi thế theo tình huống (đúng tình huống thì chọn "Lợi thế" ở trên rồi tung):\n${notes.join('\n')}`}>
                      {' '}▲?
                    </span>
                  )}
                </td>
                <td>
                  <button className="roll-btn sm" data-d20={SKILL_LABEL_VI[sk] ?? sk} onClick={() => rollSkill(sk, bonus)}>
                    {fmtMod(bonus)}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ Spells */

const CASTER_LABEL: Record<CasterType, string> = {
  full: 'Full caster',
  half: 'Half caster',
  third: 'Third caster (subclass)',
  pact: 'Pact Magic (Warlock)',
  none: 'Không phải caster',
};
const CAST_KIND_LABEL: Record<Spell['castKind'], string> = {
  attack: 'Đòn đánh phép',
  save: 'Bắt cứu nguy (save)',
  heal: 'Hồi máu (heal)',
  damage: 'Sát thương thẳng (tự trúng)',
  rider: 'Cộng dmg (rider)',
  utility: 'Tiện ích / hiệu ứng',
};

function SpellsTab({ draft, commit }: EditorCtx) {
  const beginCast = useStore((s) => s.beginCast);
  // what the linked token concentrates on — lasting spells (Call Lightning…) re-use without a slot while it holds
  const concOn = useStore((s) => s.room?.tokens.find((t) => t.id === draft.tokenId)?.concentration?.name);
  const casting = useStore((s) => s.castingSpell);
  const caster = casterTypeOf(draft);
  const ability = spellcastingAbilityOf(draft);
  const dc = spellSaveDc(draft);
  const atk = spellAttackBonus(draft);
  const spells = draft.spells ?? [];
  const prepared = spells.filter((s) => s.level === 0 || s.prepared).length;
  const wl = warlockLevel(draft);
  const wiz = wizardLevel(draft) > 0;
  const [scribeMode, setScribeMode] = useState<ScribeMode>(() => (spellbookCounts(draft).freeLeft > 0 ? 'free' : 'copied'));
  /** A new leveled Wizard spell goes into the spellbook: free from leveling, or copied for gold. */
  function addSpell(sp: Spell) {
    if (wiz && sp.level > 0 && scribeMode !== 'none') {
      const r = scribeSpell(draft, sp, scribeMode);
      if (typeof r === 'string') return flashError(r);
      if (scribeMode === 'copied') flashError(`📖 Đã chép ${sp.name} vào sổ: −${50 * sp.level} gp, mất ${2 * sp.level} giờ`);
      return commit(r);
    }
    set({ spells: [...spells, sp] });
  }

  const set = (patch: Partial<CharacterSheet>) => commit({ ...draft, ...patch });
  const upd = (id: string, patch: Partial<Spell>) =>
    set({ spells: spells.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const byLevel = new Map<number, Spell[]>();
  for (const s of spells) byLevel.set(s.level, [...(byLevel.get(s.level) ?? []), s]);

  const multi = (draft.classes?.length ?? 0) > 0;

  return (
    <div className="spells-tab">
      <ClassListEditor draft={draft} commit={commit} />

      <div className="spell-head">
        {!multi && (
          <label>
            Loại caster
            <select
              value={draft.casterTypeOverride ?? ''}
              onChange={(e) =>
                set({ casterTypeOverride: (e.target.value || null) as CasterType | null })
              }
            >
              <option value="">tự nhận ({CASTER_LABEL[caster]})</option>
              {(['full', 'half', 'third', 'pact', 'none'] as CasterType[]).map((c) => (
                <option key={c} value={c}>
                  {CASTER_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Ability
          <select
            value={draft.spellcastingAbility ?? ''}
            onChange={(e) => set({ spellcastingAbility: (e.target.value || null) as Ability | null })}
          >
            <option value="">tự nhận{ability ? ` (${ABILITY_LABEL[ability]})` : ''}</option>
            {ABILITIES.map((a) => (
              <option key={a} value={a}>
                {ABILITY_LABEL[a]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {caster === 'none' ? (
        <p className="hint">
          Class này không phải spellcaster. Nếu sai, chọn "Loại caster" ở trên.
        </p>
      ) : (
        <p className="spell-stats">
          <strong>Spell save DC {dc ?? '—'}</strong> · Spell atk {atk == null ? '—' : fmtMod(atk)} ·
          đã chuẩn bị {prepared} phép
        </p>
      )}

      {wiz && <SpellbookBar draft={draft} mode={scribeMode} setMode={setScribeMode} />}
      {sorcererLevel(draft) >= 2 && <MetamagicBar draft={draft} commit={commit} />}
      {draft.wildShape && (
        <p className="hint over">🐾 Đang Wild Shape ({draft.wildShape.name}): không đúc phép được (Druid cấp 18 trở lên thì được — Beast Spells).</p>
      )}

      {casting && (
        <p className="hint cast-armed">
          🪄 Đang ra <strong>{casting.spell.name}</strong> — bấm token địch trên bản đồ. (Esc để hủy)
        </p>
      )}

      {[...byLevel.keys()]
        .sort((a, b) => a - b)
        .map((lvl) => (
          <div key={lvl} className="spell-group">
            <span className="sg-label">{lvl === 0 ? 'Cantrip' : `Cấp ${lvl}`}</span>
            {byLevel.get(lvl)!.map((sp) => (
              <SpellRow
                key={sp.id}
                sp={sp}
                canCast={caster !== 'none'}
                onCast={(castAtLevel) => beginCast(draft.id, sp, castAtLevel)}
                onRitual={canCastAsRitual(draft, sp) ? () => beginCast(draft.id, sp, undefined, false, { ritual: true }) : undefined}
                inBook={wiz && isSpellbookSpell(draft, sp) ? (sp.scribed ?? 'free') : undefined}
                freeCast={sp.level > 0 ? passiveFreeCast(draft, sp.name) : null}
                freePool={sp.level > 0 ? poolFreeCast(draft, sp.name) : null}
                onRecast={
                  canRecastNow(sp, concOn)
                    ? () => {
                        const rc = recastOf(sp)!;
                        const lvl = sp.lastCastLevel && sp.lastCastLevel > sp.level ? sp.lastCastLevel : undefined;
                        beginCast(draft.id, recastForm(sp, rc), rc.dice ? undefined : lvl, true);
                      }
                    : undefined
                }
                recastHint={recastOf(sp)}
                caster={caster}
                spellSlots={draft.spellSlots}
                showAgonizingBlast={wl > 0}
                castingClasses={castingClassesOf(draft).map((c) => c.name)}
                onChange={(p) => upd(sp.id, p)}
                onRescale={
                  sp.level === 0 && rescaleCantripSpell(sp, draft)
                    ? () => upd(sp.id, rescaleCantripSpell(sp, draft)!)
                    : undefined
                }
                onDelete={() => set({ spells: spells.filter((x) => x.id !== sp.id) })}
              />
            ))}
          </div>
        ))}

      {/* in view mode too: players pick their spells without hunting for ✏ Sửa */}
      {/* a non-caster with no spells: the picker stays folded (a feat / item spell can still be added) */}
      <details className="spell-adder-box" open={(spells.length === 0 && caster !== 'none') || undefined}>
        <summary>+ Chọn phép theo nghề</summary>
        <SpellAdder draft={draft} onAdd={addSpell} />
      </details>
      {spells.length === 0 && caster !== 'none' && <p className="empty">Chưa có phép nào.</p>}
    </div>
  );
}

function SpellRow({
  sp,
  canCast,
  castingClasses,
  showAgonizingBlast,
  caster,
  spellSlots,
  onCast,
  onRecast,
  onRitual,
  inBook,
  freeCast,
  freePool,
  recastHint,
  onChange,
  onRescale,
  onDelete,
}: {
  sp: Spell;
  /** Cast as a ritual: no slot, 10 minutes longer. */
  onRitual?: () => void;
  /** Wizard spellbook: how this spell got into the book. */
  inBook?: 'free' | 'copied';
  /** Cast without a slot through a feature (at will / once per long rest). */
  freeCast?: 'atWill' | 'daily' | null;
  freePool?: { name: string; left: number; max: number } | null;
  canCast: boolean;
  /** Multiclass: the sheet's casting classes (a spell picks one → its ability / DC). */
  castingClasses: string[];
  /** Has Warlock levels: offer the Agonizing Blast / Repelling Blast toggles on damage cantrips
   *  (2024 — any one, not just Eldritch Blast). */
  showAgonizingBlast?: boolean;
  /** Vancian casters (full/half/third) can pick a higher slot to "Nâng ô" (upcast) — Pact Magic
   *  always auto-casts at its single slot level, so no picker for those. */
  caster?: CasterType;
  spellSlots?: SpellSlots[];
  onCast: (castAtLevel?: number) => void;
  /** Lasting spell still up (Call Lightning while concentrating): re-use it without a slot. */
  onRecast?: () => void;
  recastHint?: SpellRecast;
  onChange: (p: Partial<Spell>) => void;
  onRescale?: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [castLevel, setCastLevel] = useState(sp.level);
  useEffect(() => setCastLevel(sp.level), [sp.level]);
  const eligibleForAgonizingBlast = sp.level === 0 && (sp.damage?.length ?? 0) > 0;
  // Repelling Blast pushes on a HIT, so — unlike Agonizing Blast — it only makes sense on an
  // attack-roll cantrip, not a save-based damaging one.
  const eligibleForRepellingBlast =
    sp.level === 0 && sp.castKind === 'attack' && (sp.damage?.length ?? 0) > 0;
  const upcastLevels =
    sp.level > 0 && caster && caster !== 'pact' && caster !== 'none'
      ? (spellSlots ?? []).filter((s) => s.level >= sp.level).sort((a, b) => a.level - b.level)
      : [];
  return (
    <div className="spell-row">
      <div className="sr-line">
        {sp.level > 0 && (
          <input
            type="checkbox"
            checked={sp.prepared || !!sp.alwaysPrepared}
            disabled={!!sp.alwaysPrepared}
            title={sp.alwaysPrepared ? `Luôn chuẩn bị (${sp.alwaysPrepared}), không tính vào giới hạn` : 'Đã chuẩn bị'}
            onChange={(e) => onChange({ prepared: e.target.checked })}
          />
        )}
        {sp.alwaysPrepared && (
          <span className="sr-tag" title={`Luôn chuẩn bị nhờ ${sp.alwaysPrepared}: tự thêm / gỡ theo cấp, không tính vào giới hạn chuẩn bị`}>
            ★
          </span>
        )}
        <input
          className="sr-name"
          value={sp.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <input
          className="sr-lvl"
          type="number"
          min={0}
          max={9}
          value={sp.level}
          title="Cấp phép (0 = cantrip)"
          onChange={(e) => onChange({ level: Math.max(0, Math.min(9, Number(e.target.value))) })}
        />
        {sp.concentration && <span className="sr-tag" title="Cần tập trung">C</span>}
        {sp.ritual && <span className="sr-tag" title="Ritual: đúc thêm 10 phút, không tốn ô">R</span>}
        {freeCast && (
          <span className="sr-tag" title={freeCast === 'atWill' ? 'Đúc không tốn ô (invocation)' : 'Đúc không tốn ô 1 lần mỗi nghỉ dài (invocation)'}>
            {freeCast === 'atWill' ? '∞' : '1×'}
          </span>
        )}
        {freePool && (
          <span className="sr-tag" title={`${freePool.name}: đúc ở cấp thấp nhất không tốn ô, còn ${freePool.left}/${freePool.max} lượt mỗi nghỉ dài; hết lượt thì trừ ô`}>
            {freePool.left}/{freePool.max}
          </span>
        )}
        {inBook && (
          <span className="sr-tag" title={inBook === 'copied' ? 'Trong sổ phép: chép (đã trả vàng)' : 'Trong sổ phép: miễn phí khi lên cấp'}>
            📖
          </span>
        )}
        {showAgonizingBlast && eligibleForAgonizingBlast && (
          <button
            className={`sr-agonizing ${sp.agonizingBlast ? 'on' : ''}`}
            title={
              'Agonizing Blast (2024): chọn MỘT cantrip Warlock gây sát thương để cộng CHA mod vào sát thương — ' +
              'không chỉ Eldritch Blast, và lặp lại invocation này để chọn thêm cantrip khác. Bấm để bật/tắt cho phép này.'
            }
            onClick={() => onChange({ agonizingBlast: !sp.agonizingBlast })}
          >
            ⚡ Agonizing Blast
          </button>
        )}
        {showAgonizingBlast && eligibleForRepellingBlast && (
          <button
            className={`sr-agonizing ${sp.repellingBlast ? 'on' : ''}`}
            title={
              'Repelling Blast (2024): chọn MỘT cantrip Warlock gây sát thương (phải là đòn tấn công, không phải save) — ' +
              'khi trúng, đẩy mục tiêu 10ft, 1 lần mỗi lượt của bạn. Không chỉ Eldritch Blast. Bấm để bật/tắt cho phép này.'
            }
            onClick={() => onChange({ repellingBlast: !sp.repellingBlast })}
          >
            💨 Repelling Blast
          </button>
        )}
        {castingClasses.length > 1 && (
          <select
            className="sr-class"
            value={sp.castingClass ?? ''}
            title="Nghề ra phép: dùng chỉ số ra phép + DC của nghề này (đa nghề)"
            onChange={(e) => onChange({ castingClass: e.target.value || undefined })}
          >
            <option value="">nghề?</option>
            {castingClasses.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        )}
        {onRescale && (
          <button
            className="link"
            title="Cập nhật số dice sát thương theo cấp hiện tại"
            onClick={onRescale}
          >
            ⟳
          </button>
        )}
        {canCast && upcastLevels.length > 0 && (
          <select
            className="sr-upcast play-keep"
            value={castLevel}
            title="Nâng ô: chọn Spell Slot cấp cao hơn để trừ khi ra phép này (sát thương/hiệu ứng vẫn chỉnh tay như thường)"
            onChange={(e) => setCastLevel(Number(e.target.value))}
          >
            {upcastLevels.map((s) => (
              <option key={s.level} value={s.level} disabled={s.used >= s.max}>
                Cấp {s.level} ({Math.max(0, s.max - s.used)}/{s.max})
              </option>
            ))}
          </select>
        )}
        {canCast && (
          <button
            className="roll-btn strong"
            onClick={() => onCast(upcastLevels.length > 0 ? castLevel : undefined)}
            title="Ra phép (chọn mục tiêu)"
          >
            🪄
          </button>
        )}
        {canCast && onRitual && (
          <button className="roll-btn" onClick={onRitual} title="Đúc dạng nghi thức (Ritual): thêm 10 phút, không tốn ô phép, không tốn action">
            📖R
          </button>
        )}
        {canCast && onRecast && (
          <button
            className="roll-btn"
            onClick={onRecast}
            title={`Lặp lại phép đang duy trì — không tốn ô phép${
              recastHint?.economy === 'action' ? ', tốn 1 action' : recastHint?.economy === 'bonus' ? ', tốn 1 bonus action' : ''
            }${recastHint?.dice ? ` (${recastHint.dice})` : ''}${sp.lastCastLevel && sp.lastCastLevel > sp.level ? `, giữ ô cấp ${sp.lastCastLevel}` : ''}`}
          >
            🔁
          </button>
        )}
        <button className="link" onClick={() => setOpen(!open)}>
          {open ? '▲' : '▾'}
        </button>
        <button className="link" onClick={onDelete}>
          ✕
        </button>
      </div>
      {open && (
        <div className="sr-detail">
          <label>
            Kiểu
            <select
              value={sp.castKind}
              onChange={(e) => onChange({ castKind: e.target.value as Spell['castKind'] })}
            >
              {(Object.keys(CAST_KIND_LABEL) as Spell['castKind'][]).map((k) => (
                <option key={k} value={k}>
                  {CAST_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="chk">
            <input
              type="checkbox"
              checked={sp.concentration ?? false}
              onChange={(e) => onChange({ concentration: e.target.checked })}
            />
            Tập trung
          </label>

          {sp.castKind === 'rider' && (
            <label>
              Dmg cộng
              <input
                className="xd-dice"
                placeholder="1d6"
                value={sp.rider?.dice ?? ''}
                onChange={(e) =>
                  onChange({ rider: { dice: e.target.value, type: sp.rider?.type ?? 'force' } })
                }
              />
              <DamageTypeSelect
                value={sp.rider?.type}
                onChange={(v) => onChange({ rider: { dice: sp.rider?.dice ?? '1d6', type: v ?? '' } })}
              />
            </label>
          )}

          {sp.castKind === 'heal' && (
            <label>
              Hồi máu (cộng mod tự động)
              <input
                className="xd-dice"
                placeholder="2d4"
                value={sp.heal ?? ''}
                onChange={(e) => onChange({ heal: e.target.value || undefined })}
              />
            </label>
          )}

          {(sp.castKind === 'attack' || sp.castKind === 'save' || sp.castKind === 'damage') && (
            <label className="grow">
              {sp.castKind === 'save'
                ? 'Sát thương khi fail save'
                : sp.castKind === 'damage'
                  ? 'Sát thương (tự trúng)'
                  : 'Sát thương'}
              <ExtraDamageEditor
                parts={sp.damage}
                onChange={(parts) => onChange({ damage: parts })}
              />
            </label>
          )}

          {sp.castKind === 'save' && (
            <>
              <label>
                Cứu bằng
                <select
                  value={sp.save?.ability ?? 'wis'}
                  onChange={(e) =>
                    onChange({
                      save: { ...(sp.save ?? { ability: 'wis' }), ability: e.target.value as Ability },
                    })
                  }
                >
                  {ABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {ABILITY_LABEL[a]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                DC ép
                <input
                  className="sr-lvl"
                  type="number"
                  placeholder="tự"
                  value={sp.save?.dcOverride ?? ''}
                  onChange={(e) =>
                    onChange({
                      save: {
                        ...(sp.save ?? { ability: 'wis' }),
                        dcOverride: e.target.value ? Number(e.target.value) : undefined,
                      },
                    })
                  }
                />
              </label>
              <label>
                Cứu lại mỗi lượt
                <select
                  value={sp.save?.repeat ?? 'none'}
                  onChange={(e) =>
                    onChange({
                      save: {
                        ...(sp.save ?? { ability: 'wis' }),
                        repeat: e.target.value as 'none' | 'start-of-turn' | 'end-of-turn',
                      },
                    })
                  }
                >
                  <option value="none">không</option>
                  <option value="end-of-turn">cuối lượt</option>
                  <option value="start-of-turn">đầu lượt</option>
                </select>
              </label>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={sp.save?.halfOnSave ?? false}
                  onChange={(e) =>
                    onChange({
                      save: { ...(sp.save ?? { ability: 'wis' }), halfOnSave: e.target.checked || undefined },
                    })
                  }
                />
                Nửa dmg khi save thành công
              </label>
            </>
          )}

          {(sp.castKind === 'save' || sp.castKind === 'utility') && (
            <>
              <label>
                Hiệu ứng
                <input
                  value={sp.effect?.name ?? ''}
                  placeholder="tên hiệu ứng"
                  onChange={(e) =>
                    onChange({ effect: { ...(sp.effect ?? { name: '' }), name: e.target.value } })
                  }
                />
              </label>
              <label>
                Trạng thái
                <select
                  value={sp.effect?.condition ?? ''}
                  onChange={(e) =>
                    onChange({
                      effect: {
                        ...(sp.effect ?? { name: sp.name }),
                        condition: (e.target.value || undefined) as ConditionType | undefined,
                      },
                    })
                  }
                >
                  <option value="">— không —</option>
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {CONDITION_VI[c]}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          <label>
            Tầm
            <input
              className="sr-range"
              value={sp.range ?? ''}
              placeholder="150ft / Chạm"
              onChange={(e) => onChange({ range: e.target.value || undefined })}
            />
          </label>
          <label>
            Vùng (AoE)
            <input
              className="sr-range"
              value={sp.area ?? ''}
              placeholder="cầu 20ft / nón 15ft"
              onChange={(e) => onChange({ area: e.target.value || undefined })}
            />
          </label>

          <label className="grow">
            Ghi chú / hướng dẫn
            <textarea
              className="sr-notes"
              rows={2}
              value={sp.notes ?? ''}
              placeholder="cách hoạt động, hiệu ứng phụ…"
              onChange={(e) => onChange({ notes: e.target.value || undefined })}
            />
          </label>
        </div>
      )}
    </div>
  );
}

const CLASS_NAMES = ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'];

/**
 * Class list of a (multiclass) character: one row per class with its own subclass + level. Total level, proficiency
 * bonus, hit dice pools, spell slots, class features and subclass features all derive from it. Also warns about the
 * SRD multiclass prerequisites (13+ in each class' primary ability) and non-stacking Extra Attack.
 */
function ClassListEditor({ draft, commit }: EditorCtx) {
  const isDm = useStore((s) => s.isDm());
  const classes = sheetClasses(draft);
  const enemyOnly = classes.filter((c) => ENEMY_ONLY_CLASS_KEYS.has((c.name ?? '').trim().toLowerCase())).map((c) => c.name);
  const multi = (draft.classes?.length ?? 0) > 0;
  const total = totalLevelOf(draft);
  const issues = multiclassIssues(draft);
  const extra = extraAttackClasses(draft);
  const set = (patch: Partial<CharacterSheet>) => {
    const next = { ...draft, ...patch };
    // total level + proficiency bonus follow the class list right away (the server derives them too)
    if (next.classes?.length) {
      next.level = Math.max(1, totalLevelOf(next));
      next.proficiencyBonus = proficiencyByLevel(next.level);
    }
    commit(next);
  };

  function setClass(i: number, patch: Partial<ClassEntry>) {
    set({ classes: classes.map((c, j) => (j === i ? { ...c, ...patch } : c)), subclass: undefined });
  }
  function removeClass(i: number) {
    const list = classes.filter((_, j) => j !== i);
    // back to one class: restore the plain single-class fields (the multiclass label "A 3 / B 2" is derived)
    if (list.length <= 1) {
      const only = list[0];
      set({ classes: undefined, className: only?.name ?? '', level: only?.level ?? 1, subclass: only?.subclass });
    } else set({ classes: list });
  }

  return (
    <div className="mc-editor">
      <span className="sg-label">Nghề {multi ? `· tổng cấp ${total}` : ''}</span>
      {classes.map((c, i) => (
        <div key={i} className="mc-row">
          <input
            className="mc-name"
            list="mc-class-names"
            value={c.name}
            placeholder="Wizard"
            onChange={(e) => setClass(i, { name: e.target.value })}
          />
          <input
            className="mc-sub"
            list={`mc-sub-${i}-${draft.id}`}
            value={c.subclass ?? ''}
            placeholder="subclass"
            onChange={(e) => setClass(i, { subclass: e.target.value || undefined })}
          />
          <datalist id={`mc-sub-${i}-${draft.id}`}>
            {Array.from(
              new Set(
                SUBCLASS_DEFS.filter((d) => d.class.toLowerCase() === (c.name ?? '').trim().toLowerCase()).map(
                  (d) => d.subclass,
                ),
              ),
            ).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <input
            className="mc-lvl"
            type="number"
            min={1}
            max={Math.max(1, 20 - (total - c.level))}
            value={c.level}
            title="Cấp của nghề này (tổng tối đa 20)"
            onChange={(e) => setClass(i, { level: Math.max(1, Math.min(20 - (total - c.level), Number(e.target.value))) })}
          />
          <span className="mc-type">{casterTypeForClass(c.name, c.subclass)}</span>
          {classes.length > 1 && (
            <button className="link edit-only" title="Bỏ nghề này" onClick={() => removeClass(i)}>
              ✕
            </button>
          )}
        </div>
      ))}
      <datalist id="mc-class-names">
        {[...CLASS_NAMES, ...(isDm ? CUSTOM_CLASS_NAMES : PLAYER_CUSTOM_CLASS_NAMES)].map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <button
        className="link edit-only"
        disabled={total >= 20}
        onClick={() => set({ classes: [...classes, { name: '', level: 1 }], subclass: undefined })}
      >
        + nghề phụ (đa nghề)
      </button>
      {enemyOnly.length > 0 && (
        <p className="hint mc-warn">
          ⚠ {enemyOnly.join(', ')}: bàn chơi chỉ dùng cho kẻ địch / NPC, người chơi không chọn được.
        </p>
      )}
      {issues.length > 0 && (
        <p className="hint mc-warn">
          ⚠ Chưa đủ điều kiện đa nghề (cần 13+ ở chỉ số chính của <em>mọi</em> nghề): {issues.join(' · ')}
        </p>
      )}
      {extra.length > 1 && (
        <p className="hint">
          ℹ Extra Attack từ {extra.join(' + ')} <strong>không cộng dồn</strong> (tối đa 2 đòn từ feature này).
        </p>
      )}
      {spellLimits(draft).length > 0 && (
        <div className="mc-limits">
          {spellLimits(draft).map((l) => (
            <span key={l.cls} className={l.preparedUsed > l.preparedMax || l.cantripsUsed > l.cantripsMax ? 'over' : ''}>
              {l.cls} {l.level}: chuẩn bị {l.preparedUsed}/{l.preparedMax}
              {l.cantripsMax > 0 ? ' · cantrip ' + l.cantripsUsed + '/' + l.cantripsMax : ''}
            </span>
          ))}
        </div>
      )}
      {multi && (
        <p className="hint">
          Đa nghề: cấp tổng, Thành thạo (PB), hit dice (gộp theo loại d), ô phép (nghề caster cộng dồn — half caster
          làm tròn lên) đều tự tính. Save / kỹ năng khởi đầu chỉ lấy từ nghề đầu tiên.
        </p>
      )}
    </div>
  );
}

/**
 * Action / Bonus Action / Reaction of the sheet's token this turn (reset when its turn starts) plus Extra Attack
 * progress. Click a pip to spend / refund by hand. Shown only while initiative is running.
 */
function EconomyBar({ token, sheet }: { token: Token | null; sheet: CharacterSheet }) {
  const send = useStore((s) => s.send);
  const running = useStore((s) => s.room?.initiative.running);
  if (!token || !running) return null;
  const used = token.turnUsed ?? {};
  const max = attacksPerAction(sheet);
  const flip = (k: 'action' | 'bonus' | 'reaction') =>
    send({ t: 'setTurnUsed', tokenId: token.id, patch: k === 'action' && used.action ? { action: false, attacks: 0 } : { [k]: !used[k] } });
  const pip = (k: 'action' | 'bonus' | 'reaction', label: string, title: string) => (
    <button key={k} className={'eco-pip ' + (used[k] ? 'spent' : 'ready')} title={title} onClick={() => flip(k)}>
      {used[k] ? '○' : '●'} {label}
    </button>
  );
  return (
    <div className="economy-bar">
      {pip('action', 'Action', 'Action lượt này (đánh, ra phép, Dash…) — bấm để đổi trạng thái')}
      {pip('bonus', 'Bonus', 'Bonus Action lượt này')}
      {pip('reaction', 'Reaction', 'Reaction — hồi ở đầu lượt của bạn')}
      {max > 1 && (
        <span className="eco-attacks" title="Extra Attack không cộng dồn giữa các nghề">
          Đòn: {used.attacks ?? 0}/{max}
        </span>
      )}
    </div>
  );
}

/** Memoised: takes no props, so it only re-renders when its own store selectors change. */
export const SheetDock = memo(SheetDockImpl);

/** A feature's counter (Mass…): its value with − / + buttons. The server raises it on attacks and damage taken. */
function FeatureCounters({ draft, set, only }: { draft: CharacterSheet; set: (p: Partial<CharacterSheet>) => void; only?: string }) {
  const list = counterFeatures(draft).filter((f) => !only || f.id === only);
  if (!list.length) return null;
  return (
    <>
      {list.map((f) => {
        const max = counterMax(f, draft);
        const v = Math.min(max, draft.featureCounters?.[f.id] ?? 0);
        const put = (n: number) => set({ featureCounters: { ...(draft.featureCounters ?? {}), [f.id]: Math.max(0, Math.min(max, n)) } });
        return (
          <span key={f.id} className="cf-uses feature-counter" title={`${f.counter!.label}: tự cộng khi tấn công / chịu đòn (mỗi lượt một lần mỗi loại)${f.counter!.rage ? ', về 0 khi hết Rage' : ''}`}>
            <span className="cf-label">{f.counter!.label}:</span>
            <button className="cf-btn" disabled={v <= 0} onClick={() => put(v - 1)}>−</button>
            <strong>{v}/{max}</strong>
            <button className="cf-btn" disabled={v >= max} onClick={() => put(v + 1)}>+</button>
          </span>
        );
      })}
    </>
  );
}
