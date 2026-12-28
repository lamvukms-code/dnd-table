import { memo, useEffect, useRef, useState } from 'react';
import { IconChest, IconCog, IconHelm, IconHood, IconLantern, IconPawnPlus, IconPawns, IconPortrait, IconSkull, IconSwords } from './Icons.js';
import { cameraFollow, forgetLastCamera, onCameraMessage, postCamera, requestCamera } from '../cameraSync.js';
import {
  groupBestiary,
  attackRangeOf,
  attackKindOf,
  addCurrency,
  COIN_TYPES,
  computeSpeed,
  coverAcBonus,
  currencyInGp,
  randomLootFor,
  aoeGeometry,
  aoeTokenIds,
  defaultAnchor,
  parseArea,
  ABILITIES,
  abilityMod,
  CONDITION_VI,
  CONDITIONS,
  d20Check,
  FEET_PER_CELL,
  findCantrip,
  fmtMod,
  gridFeet,
  HEALTH_TIER_VI,
  monsterSpellFrom,
  parseRangeFeet,
  RIDER_PRESETS,
  SRD_SPELLS,
  statblockDamageParts,
  statblockHiddenFromPlayers,
  statsHiddenFromPlayers,
  tokenIsGrappled,
  moveBlockedBy,
  tokenSaveBonus,
  tokenStatblockFrom,
  walkSpeed,
  type ActiveEffect,
  type DamagePart,
  type SheetAction,
  type CharacterSheet,
  type ConditionType,
  type CoverLevel,
  type Currency,
  type MapZone,
  type Token,
  type TokenSize,
  actionLimit,
  actionAvailable,
  failCondition,
  halfOnSave,
  parseMultiattack,
  multiattackOptions,
  multiTargetSpec,
  summonSpec,
  parseSpellList,
  type MonsterSpellEntry,
  mechanicsOfKind,
  automatedFeatures,
  lightAt,
  activeLightRules,
  initiativeAdvantageWhy,
  legendaryInfo,
  tokenConditions,
  edgeFeet,
  tokenSpan,
  SCENE_LIGHTS,
  SCENE_LIGHT_VI,
  type SceneLight,
  type MapRoof,
  monsterMechanics,
  economyKindOf,
  exhaustionPenalty,
  classLine,
  moonActionsFor,
  moonSpeed,
  moonLight,
  moonCheckMode,
  moonCheckBonus,
  combineRollModes,
} from '@dnd-table/shared';
import { STREAM_MODE, useStore } from '../store.js';
import { MoonRiseLayer } from './MoonRiseLayer.js';
import { CinematicLayer } from './CinematicLayer.js';
import { LevelUpLayer } from './LevelUpLayer.js';
import { moonSubjectOf } from '../moonClient.js';
import { ImageField } from './ImageField.js';
import { TokenMaker } from './TokenMaker.js';
import { statblockFromToken } from '../statblock.js';
import { nanoIdish } from '../util.js';
import { DddiceCanvas } from './DddiceCanvas.js';
import { DamageTypeSelect, DefensesEditor } from './DefensesEditor.js';
import { GodsBaneTokenBox } from './GodsBanePanel.js';
import { RollModeToggle, type RollMode } from './SheetDock.js';
import { setMapViewCenterGetter } from '../mapView.js';
import { ZonePopup, ZONE_LIBRARY, type ZonePopupState } from './ZonePopup.js';
import { BESTIARY_GROUPS, ZONE_LAYOUTS } from '../campaignData.js';
import { ExhaustionStepper } from './Exhaustion.js';
import { DefenseLine, EffectChips, PcStatblock, StatDiamond } from './InspectorParts.js';
import { LIGHT_ICON } from './LightChip.js';
import { FogCanvas, FogTools, TokenSightFields, WallLayer, useVision, type FogTool } from './FogLayer.js';
import { VfxLayer } from './VfxLayer.js';
import { DiceLayer } from './DiceLayer.js';
import { NatMomentLayer } from './NatMomentLayer.js';
import { setInspectorDock, useInspectorDock } from '../inspectorDock.js';
import { useMediaQuery } from '../useMediaQuery.js';
import { TokenContextMenu, type TokenMenuState } from './TokenContextMenu.js';
import { ScenePartyBanner } from './ScenePartyBanner.js';
import { brutalStrikeEligible, dmMapCandidates, isBossToken, isPartySide, playerMapFileOf, tokenSeen } from '@dnd-table/shared';

/** The imported map pack's own file id, e.g. "gl_3_1_the_keep_20x24" — derived from
 *  `backgroundUrl` (`/maps/battlemaps/<id>.webp`, see MapLibrary.tsx) so a known zone layout can
 *  be looked up for whatever map is currently the scene's background. */
function mapIdFromBackgroundUrl(url: string | undefined): string | null {
  if (!url) return null;
  const file = url.split('/').pop();
  return file ? playerMapFileOf(file).replace(/\.\w+$/, '') : null;
}

/** Which map a zone belongs to: its own `mapId`, or, for a label hotspot imported before zones
 *  carried one, the zone layout that has its code. Undefined = drawn on every map. */
function zoneMapId(z: MapZone): string | undefined {
  if (z.mapId) return z.mapId;
  if (!z.hotspot || !z.code) return undefined;
  return Object.keys(ZONE_LAYOUTS).find((k) => ZONE_LAYOUTS[k].rooms.some((r) => r.code === z.code));
}
/** Zones to draw on the map whose file id is `mapId`. */
function zonesForMap(zones: MapZone[], mapId: string | null): MapZone[] {
  return zones.filter((z) => {
    const m = zoneMapId(z);
    return !m || m === mapId;
  });
}

const PLAYER_PREVIEW_KEY = 'dnd-table.dmPlayerMapPreview';
function readPlayerPreview(): boolean {
  try {
    return localStorage.getItem(PLAYER_PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
}

const CELL = 56; // display px per grid cell

/** Damage a failed save deals: an attack's rider save has its own (`saveDamage`, never the hit damage);
 *  a pure save action uses the action's damage parts. */
function saveFailParts(a: SheetAction, parts: DamagePart[]): DamagePart[] | undefined {
  if (typeof a.attackBonus === 'number') return a.saveDamage?.length ? a.saveDamage : undefined;
  return parts.length ? parts : undefined;
}
const NO_ZONES: MapZone[] = [];

/** A token's walking speed for the client move tracker. */
function tokenWalkSpeed(token: Token, sheets: CharacterSheet[]): number {
  const sheet = sheets.find((s) => s.tokenId === token.id);
  const conds = tokenIsGrappled(token) ? [...tokenConditions(token), 'grappled' as const] : tokenConditions(token);
  const walk = walkSpeed(sheet ? computeSpeed(sheet).speed : undefined, token.statblock?.speed, conds, (sheet ? sheet.exhaustion : token.exhaustion) ?? 0);
  // the moon: halved by a moon effect, or in dim light / darkness under some moons
  const room = useStore.getState().room;
  return moonSpeed(walk, room?.moon?.key, token.effects, room ? moonLight(room.moon?.key, lightAt(room, token)) : undefined);
}
const SIZE_CELLS: Record<TokenSize, number> = {
  tiny: 0.5,
  small: 1,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
};

/** Left tool column flyouts share one <details name>, so opening one closes the others. */
const MT_GROUP = { name: 'map-tool' } as Record<string, string>;

function BattleMapImpl() {
  // Narrow selectors (not the whole `room`): with structural sharing in the store, a sheet/log/homebrew
  // change no longer re-renders the map, and a token drag no longer re-renders unrelated slices.
  const send = useStore((s) => s.send);
  const isDm = useStore((s) => s.isDm());
  const meId = useStore((s) => s.participantId);
  const activeSceneId = useStore((s) => s.room?.activeSceneId);
  const me = useStore((s) => s.me());
  const castingSpell = useStore((s) => s.castingSpell);
  const castingMonsterSpell = useStore((s) => s.castingMonsterSpell);
  const resolveMonsterCastOnToken = useStore((s) => s.resolveMonsterCastOnToken);
  const cancelCast = useStore((s) => s.cancelCast);
  const aoe = useStore((s) => s.aoe);
  const pickPoint = useStore((s) => s.pickPoint);
  const hazards = useStore((s) => s.room?.hazards);
  const confirmAoe = useStore((s) => s.confirmAoe);
  const [aoeAim, setAoeAim] = useState<{ x: number; y: number } | null>(null);
  const resolveCastOnToken = useStore((s) => s.resolveCastOnToken);
  const map = useStore((s) => s.room?.map)!;
  const tokens = useStore((s) => s.room?.tokens)!;
  const diceTray = useStore((s) => s.room?.diceTray)!;
  const allZones = useStore((s) => s.room?.zones) ?? NO_ZONES;
  // Zones laid out for another map (e.g. label hotspots left over after the background changed)
  // stay in the scene but are not drawn — see MapToolbar's "gỡ ghim" buttons to delete them.
  const zones = zonesForMap(allZones, mapIdFromBackgroundUrl(map.backgroundUrl));
  const sheets = useStore((s) => s.room?.sheets)!;
  const initiative = useStore((s) => s.room?.initiative)!;
  const godsBaneAwake = useStore((s) => !!s.room?.godsBane?.enabled && !!s.room?.godsBane?.awakened);
  // dynamic fog: the scene light (unset with a moon up = moonlight) and who is looking
  const sceneLight = useStore((s) => s.room?.light ?? (s.room?.moon ? 'moon' : undefined));
  const [fogTool, setFogTool] = useState<FogTool>({ mode: 'none', preset: 'torch', preview: false });
  const vision = useVision(map, tokens, sheets, sceneLight, isDm, meId, fogTool.preview);
  /** Hidden by the fog for this viewer: not their own token and outside what they see. */
  const fogHides = (t: Token) =>
    !!vision && t.controllerId !== meId && !sheets.some((s) => s.tokenId === t.id && s.ownerId === meId) && !tokenSeen(vision, t);
  /** A visible player character (controlled, or linked to a sheet) has its centre on the roof's
   *  floor — follows the live drag position so the roof lifts as the token walks in. */
  function roofHasPc(r: MapRoof): boolean {
    const a = r.area;
    return tokens.some((t) => {
      if (t.hidden || !(t.controllerId || sheets.some((s) => s.tokenId === t.id))) return false;
      const px = dragPos?.id === t.id ? dragPos.x : (dragPreviews[t.id]?.x ?? t.x);
      const py = dragPos?.id === t.id ? dragPos.y : (dragPreviews[t.id]?.y ?? t.y);
      const half = SIZE_CELLS[t.size] / 2;
      const cx = px + half;
      const cy = py + half;
      return cx > a.x && cx < a.x + a.w && cy > a.y && cy < a.y + a.h;
    });
  }

  // --- movement tracker (active combatant) ---
  const activeEntry = initiative.running
    ? initiative.entries.find((e) => e.isActive)
    : undefined;
  const activeToken = activeEntry?.tokenId
    ? tokens.find((t) => t.id === activeEntry.tokenId)
    : undefined;
  const moveInfo = activeToken
    ? (() => {
        const anchor = activeToken.turnAnchor ?? { x: activeToken.x, y: activeToken.y };
        const budget = tokenWalkSpeed(activeToken, sheets) + (activeToken.extraMove ?? 0);
        const used = gridFeet(anchor, { x: activeToken.x, y: activeToken.y });
        return { anchor, budget, used, cells: budget / FEET_PER_CELL };
      })()
    : null;

  // --- spell range ring (while a cast is armed) ---
  const activeCastSpell = castingSpell?.spell ?? castingMonsterSpell?.spell;
  const castRing = activeCastSpell
    ? (() => {
        const casterTokenId = castingSpell
          ? sheets.find((s) => s.id === castingSpell.sheetId)?.tokenId
          : castingMonsterSpell?.tokenId;
        const tk = casterTokenId ? tokens.find((t) => t.id === casterTokenId) : undefined;
        // "how far does this reach": casting range, or the area for a Self spell
        const feet = Math.max(parseRangeFeet(activeCastSpell.range), parseRangeFeet(activeCastSpell.area));
        if (!tk || !feet) return null;
        return { tk, feet, radiusPx: (feet / FEET_PER_CELL) * CELL };
      })()
    : null;

  useEffect(() => {
    if (!castingSpell && !castingMonsterSpell && !aoe) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelCast();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [castingSpell, castingMonsterSpell, aoe, cancelCast]);

  // AoE template placement: origin (caster centre or chosen grid point), aim, and who is inside.
  const aoeView = (() => {
    if (!aoe) return null;
    const caster = tokens.find((t) => t.id === aoe.casterTokenId);
    const cSpan = caster ? SIZE_CELLS[caster.size] : 1;
    const cCentre = caster ? { x: caster.x + cSpan / 2, y: caster.y + cSpan / 2 } : null;
    const aim = aoeAim ?? cCentre ?? { x: 0, y: 0 };
    let origin =
      aoe.anchor === 'self' && cCentre ? cCentre : { x: Math.round(aim.x), y: Math.round(aim.y) };
    // A point-placed template can't be dropped beyond the spell's range (grid distance from the
    // caster's edge): pull the point back along the aim line to the furthest legal grid point.
    let clamped = false;
    if (aoe.anchor === 'point' && cCentre && (aoe.rangeFeet ?? 0) > 0) {
      const maxCells = (aoe.rangeFeet ?? 0) / FEET_PER_CELL + cSpan / 2;
      const dx = origin.x - cCentre.x;
      const dy = origin.y - cCentre.y;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (d > maxCells) {
        const k = maxCells / d;
        origin = { x: Math.round(cCentre.x + dx * k - 0.001 * Math.sign(dx)), y: Math.round(cCentre.y + dy * k - 0.001 * Math.sign(dy)) };
        clamped = true;
      }
    }
    const geo = aoeGeometry(aoe.spec, aoe.anchor, origin, aim, cSpan);
    const hitIds = aoeTokenIds(
      aoe.spec,
      aoe.anchor,
      origin,
      aim,
      tokens
        .filter((t) => isDm || !t.hidden)
        .map((t) => ({ id: t.id, x: t.x, y: t.y, span: SIZE_CELLS[t.size] })),
      aoe.casterTokenId,
    );
    return { geo, hitIds, cCentre, clamped, where: { origin, aim, span: cSpan } };
  })();

  const [selected, setSelected] = useState<string | null>(null);
  // the sheet's target follows a token picked here
  useEffect(() => {
    useStore.setState({ pickedTokenId: selected });
  }, [selected]);
  const [tokenMenu, setTokenMenu] = useState<TokenMenuState | null>(null);
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  // A turn starts: the DM's card shows the monster acting now — or, on a character's turn, the next
  // monster in the order — so ending a turn goes straight to the next stat block.
  const activeTokenId = activeEntry?.tokenId;
  useEffect(() => {
    if (!isDm || !activeTokenId) return;
    const room = useStore.getState().room;
    if (!room) return;
    const isMonster = (id?: string) => {
      const t = id ? room.tokens.find((x) => x.id === id) : undefined;
      return !!t?.statblock && !t.controllerId && !room.sheets.some((s) => s.tokenId === t.id);
    };
    if (isMonster(activeTokenId)) return setSelected(activeTokenId);
    const es = room.initiative.entries;
    const at = es.findIndex((e) => e.tokenId === activeTokenId);
    for (let k = 1; k < es.length; k++) {
      const e = es[(at + k) % es.length];
      if (isMonster(e.tokenId)) return setSelected(e.tokenId!);
    }
  }, [isDm, activeTokenId]);
  const [groupMode, setGroupMode] = useState(false);
  const [groupSel, setGroupSel] = useState<Set<string>>(new Set());
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const boardScrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  // The dragger's own view of the token being moved: updated on every pointer move, no network
  // round-trip. Without this, a token's position came only from `room.tokens` (the server echo of
  // the last `updateToken` send), so every drag was as laggy as the connection's round-trip time,
  // and an older echo arriving after a newer one (out-of-order over a slower link, e.g. Tailscale
  // WAN vs LAN) visibly snapped the token back mid-drag. Cleared once the drag ends and the final
  // authoritative position has been sent (see `onPointerUp`). Other viewers still see this token
  // move via the throttled `send` in `onPointerMove` below — unaffected by this local state.
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null);
  const lastDragSendRef = useRef(0);
  // After the drop the dragger keeps showing the drop square until the server's answer moves the token
  // (or, if the move was refused, until it plainly isn't coming) — no flick back to the old square
  // while the move crosses a slow link.
  const settling = useRef<{ id: string; x: number; y: number; until: number } | null>(null);
  const dragPreviews = useStore((s) => s.dragPreviews);
  useEffect(() => {
    const st = settling.current;
    if (!st) return;
    const t = tokens.find((x) => x.id === st.id);
    if (!t || t.x !== st.x || t.y !== st.y) {
      settling.current = null;
      setDragPos((p) => (p?.id === st.id && !drag.current ? null : p));
    }
  }, [tokens]);
  // --- Free camera (Owlbear-style) -------------------------------------------------------------
  // The board is NOT inside a native scroll area any more. The viewport (`.board-scroll`) is a
  // fixed, overflow-hidden window and the board floats inside it under a
  // `translate(pan) scale(zoom)` transform. The old scroll-based version could never place the
  // board anywhere but flush with the scroll origin — zoomed out below the viewport size it was
  // stuck in the top-left corner, and panning stopped at the edge of a fixed 600px padding.
  // Now the map can be dragged anywhere (only clamped so a sliver always stays on screen), zooms
  // around the cursor, and is fitted + centred whenever a scene/map size loads.
  //
  // Pan lives in a ref and is written straight to the board's style while dragging, so a pan
  // doesn't re-render this (large) component on every pointer move. Zoom is React state because
  // the UI shows it and pointer→cell maths reads it; all such maths goes through
  // `boardRef.getBoundingClientRect()`, which already includes the transform.
  const panDrag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const suppressBoardClick = useRef(false);
  // --- DM zones: label hotspots loaded from a zone layout ("Nạp mã vùng"); clicking one shows
  //     its read-aloud/DM text (see ZonePopup). Hand-drawing zones was removed 06/12. ---
  const [makerFile, setMakerFile] = useState<File | null>(null);
  // A tap anywhere outside the tool column closes its open flyout (Owlbear-style popovers).
  const toolsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const root = toolsRef.current;
      if (!root || root.contains(e.target as Node)) return;
      root.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
    };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, []);
  const [zonePopup, setZonePopup] = useState<ZonePopupState>(null);
  // DM's labelled copy of the map (players never receive `dmBackgroundUrl`). The DM can flip to the
  // players' image to see what the table sees; label hotspots only make sense over the labelled one.
  const [playerPreview, setPlayerPreview] = useState(readPlayerPreview);
  const showDmMap = isDm && !!map.dmBackgroundUrl && !playerPreview;
  const boardImage = showDmMap ? map.dmBackgroundUrl : map.backgroundUrl;
  function togglePlayerPreview() {
    setPlayerPreview((v) => {
      try {
        localStorage.setItem(PLAYER_PREVIEW_KEY, v ? '0' : '1');
      } catch {
        /* storage blocked: toggle for this tab only */
      }
      return !v;
    });
  }
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const pan = useRef({ x: 0, y: 0 });
  const ZOOM_MIN = 0.1;
  const ZOOM_MAX = 4;
  /** How much of the board (px on screen) must stay inside the viewport, so it can't be lost. */
  const PAN_KEEP = 80;
  const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

  function clampPan(x: number, y: number, z: number) {
    const vp = boardScrollRef.current;
    if (!vp) return { x, y };
    const bw = map.cols * CELL * z;
    const bh = map.rows * CELL * z;
    const keepX = Math.min(PAN_KEEP, bw);
    const keepY = Math.min(PAN_KEEP, bh);
    return {
      x: Math.min(vp.clientWidth - keepX, Math.max(keepX - bw, x)),
      y: Math.min(vp.clientHeight - keepY, Math.max(keepY - bh, y)),
    };
  }
  function cameraTransform() {
    return `translate(${pan.current.x}px, ${pan.current.y}px) scale(${zoomRef.current})`;
  }
  useEffect(() => {
    setMapViewCenterGetter(() => {
      const vp = boardScrollRef.current;
      const z = zoomRef.current;
      const w = vp?.clientWidth ?? 0;
      const h = vp?.clientHeight ?? 0;
      const cx = Math.floor((w / 2 - pan.current.x) / (CELL * z));
      const cy = Math.floor((h / 2 - pan.current.y) / (CELL * z));
      return {
        x: Math.max(0, Math.min(map.cols - 1, cx)),
        y: Math.max(0, Math.min(map.rows - 1, cy)),
      };
    });
    return () => setMapViewCenterGetter(null);
  });
  function applyCamera(x: number, y: number, z: number) {
    pan.current = clampPan(x, y, z);
    zoomRef.current = z;
    if (boardRef.current) boardRef.current.style.transform = cameraTransform();
    setZoom(z);
  }
  /** Zoom to `next`, keeping the point under (clientX, clientY) — or the viewport centre if
   *  omitted — visually fixed. */
  function zoomTo(next: number, clientX?: number, clientY?: number) {
    const vp = boardScrollRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const sx = (clientX ?? rect.left + rect.width / 2) - rect.left;
    const sy = (clientY ?? rect.top + rect.height / 2) - rect.top;
    const prev = zoomRef.current;
    const z = clampZoom(next);
    // the board-space point under the anchor stays under the anchor
    const wx = (sx - pan.current.x) / prev;
    const wy = (sy - pan.current.y) / prev;
    applyCamera(sx - wx * z, sy - wy * z, z);
  }
  function zoomBy(factor: number, clientX?: number, clientY?: number) {
    zoomTo(zoomRef.current * factor, clientX, clientY);
  }
  /** Fit the whole map in the viewport (never above 100% for small maps) and centre it. */
  function fitToView() {
    const vp = boardScrollRef.current;
    if (!vp || vp.clientWidth === 0 || vp.clientHeight === 0) return;
    const bw = map.cols * CELL;
    const bh = map.rows * CELL;
    const margin = 24;
    const z = clampZoom(Math.min(1, (vp.clientWidth - margin * 2) / bw, (vp.clientHeight - margin * 2) / bh));
    applyCamera((vp.clientWidth - bw * z) / 2, (vp.clientHeight - bh * z) / 2, z);
  }
  function startPan(e: React.PointerEvent) {
    panDrag.current = { x: e.clientX, y: e.clientY, panX: pan.current.x, panY: pan.current.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  // the DM's token list asks to find a token: centre the camera on it and select it
  const focusReq = useStore((s) => s.focusTokenReq);
  useEffect(() => {
    if (!focusReq) return;
    const t = useStore.getState().room?.tokens.find((x) => x.id === focusReq.id);
    const vp = boardScrollRef.current;
    if (!t || !vp) return;
    const z = Math.max(zoomRef.current, 0.6);
    const c = SIZE_CELLS[t.size] / 2;
    applyCamera(vp.clientWidth / 2 - (t.x + c) * CELL * z, vp.clientHeight / 2 - (t.y + c) * CELL * z, z);
    setSelected(t.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusReq]);

  const selectedToken = tokens.find((t) => t.id === selected) ?? null;
  const inspectorDock = useInspectorDock();

  // Fit + centre when a scene's map (size) loads. Deferred a frame: right after mount the
  // viewport flex item may not have its real size yet.
  useEffect(() => {
    const raf = requestAnimationFrame(fitToView);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.cols, map.rows, activeSceneId]);

  // The recording window frames what the DM screen looks at (see cameraSync.ts): the DM screen
  // posts its camera a few times a second when it changes; the recording window follows it.
  useEffect(() => {
    if (STREAM_MODE) {
      const off = onCameraMessage((msg) => {
        if (msg.t !== 'camera' || !cameraFollow.on) return;
        const vp = boardScrollRef.current;
        const v = msg.v;
        if (!vp || !vp.clientWidth || v.sceneId !== activeSceneId) return;
        // same framing in a differently sized window
        const z = clampZoom(v.zoom * Math.min(vp.clientWidth / Math.max(1, v.w), vp.clientHeight / Math.max(1, v.h)));
        applyCamera(vp.clientWidth / 2 - v.cx * z, vp.clientHeight / 2 - v.cy * z, z);
      });
      requestCamera();
      return off;
    }
    if (!isDm) return;
    const post = () => {
      const vp = boardScrollRef.current;
      if (!vp || !activeSceneId) return;
      const z = zoomRef.current;
      postCamera({
        cx: (vp.clientWidth / 2 - pan.current.x) / z,
        cy: (vp.clientHeight / 2 - pan.current.y) / z,
        zoom: z,
        w: vp.clientWidth,
        h: vp.clientHeight,
        sceneId: activeSceneId,
      });
    };
    const iv = window.setInterval(post, 150);
    const off = onCameraMessage((msg) => {
      if (msg.t === 'ask') {
        forgetLastCamera();
        post();
      }
    });
    return () => {
      window.clearInterval(iv);
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDm, activeSceneId]);

  // Viewport resized (window, sheet dock dragged taller/shorter): keep the board reachable.
  useEffect(() => {
    const vp = boardScrollRef.current;
    if (!vp || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => applyCamera(pan.current.x, pan.current.y, zoomRef.current));
    ro.observe(vp);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.cols, map.rows]);

  // Wheel = zoom around the cursor (Owlbear-style). Native non-passive listener: React's onWheel
  // is passive, so preventDefault() there can't stop the BROWSER's own Ctrl+wheel page zoom from
  // stacking under ours. Ctrl+wheel (= trackpad pinch) is scaled differently since a pinch fires
  // many small events; the cap stops a fast wheel spin from overshooting.
  useEffect(() => {
    const el = boardScrollRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const pinch = e.ctrlKey || e.metaKey;
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // line-mode wheels (Firefox)
      const raw = Math.exp(-dy * (pinch ? 0.01 : 0.0015));
      const cap = pinch ? 1.08 : 1.15;
      zoomBy(Math.min(cap, Math.max(1 / cap, raw)), e.clientX, e.clientY);
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.cols, map.rows]);

  // Two-finger pinch on touch screens (iPad): zoom around the fingers' midpoint and pan with it.
  // Native capture-phase listeners so the second finger never reaches the board's own handlers
  // (which would restart a one-finger pan or start a token drag). A pinch only starts while no
  // token is being dragged; the first finger's pan is cancelled when the second lands.
  useEffect(() => {
    const el = boardScrollRef.current;
    if (!el) return;
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { dist: number; zoom: number; cx: number; cy: number; panX: number; panY: number } | null = null;
    const pair = () => {
      const [a, b] = [...touches.values()];
      return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    };
    function down(e: PointerEvent) {
      if (e.pointerType !== 'touch') return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2 && !drag.current) {
        const p = pair();
        pinch = { ...p, zoom: zoomRef.current, panX: pan.current.x, panY: pan.current.y };
        panDrag.current = null;
        e.stopPropagation();
      }
    }
    function move(e: PointerEvent) {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!pinch || touches.size < 2) return;
      e.stopPropagation();
      const p = pair();
      const rect = el!.getBoundingClientRect();
      const z = clampZoom(pinch.zoom * (p.dist / pinch.dist));
      // board point that was under the starting midpoint stays under the current midpoint
      const wx = (pinch.cx - rect.left - pinch.panX) / pinch.zoom;
      const wy = (pinch.cy - rect.top - pinch.panY) / pinch.zoom;
      applyCamera(p.cx - rect.left - wx * z, p.cy - rect.top - wy * z, z);
    }
    function up(e: PointerEvent) {
      if (!touches.delete(e.pointerId)) return;
      if (pinch) {
        e.stopPropagation();
        suppressBoardClick.current = true; // the lift must not count as a tap that deselects
        setTimeout(() => (suppressBoardClick.current = false), 400);
        if (touches.size < 2) pinch = null;
      }
    }
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointercancel', up, true);
    return () => {
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', up, true);
      el.removeEventListener('pointercancel', up, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.cols, map.rows]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Delete' || !selectedToken) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (!(isDm || selectedToken.controllerId === meId)) return;
      if (!window.confirm(`Xóa token "${selectedToken.label}"?`)) return;
      send({ t: 'removeToken', id: selectedToken.id });
      setSelected(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedToken, isDm, meId, send]);

  function toggleGroup(id: string) {
    setGroupSel((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function exitGroup() {
    setGroupMode(false);
    setGroupSel(new Set());
  }

  function onPointerDown(e: React.PointerEvent, token: Token) {
    if (castingSpell) {
      void resolveCastOnToken(token.id);
      return;
    }
    if (castingMonsterSpell) {
      void resolveMonsterCastOnToken(token.id);
      return;
    }
    if (groupMode && isDm) {
      toggleGroup(token.id);
      return;
    }
    const canMove = isDm || token.controllerId === meId;
    setSelected(token.id);
    if (!canMove) return;
    const rect = boardRef.current!.getBoundingClientRect();
    drag.current = {
      id: token.id,
      dx: e.clientX - rect.left - token.x * CELL * zoom,
      dy: e.clientY - rect.top - token.y * CELL * zoom,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onBoardPointerDown(e: React.PointerEvent) {
    // Answering a pick-a-point request (teleport a creature): the clicked square is the answer.
    if (pickPoint && boardRef.current && e.target === e.currentTarget) {
      const rect = boardRef.current.getBoundingClientRect();
      const gx = Math.floor((e.clientX - rect.left) / (CELL * zoom));
      const gy = Math.floor((e.clientY - rect.top) / (CELL * zoom));
      send({ t: 'resolvePick', id: pickPoint.promptId, x: gx, y: gy });
      useStore.getState().setPickPoint(null);
      return;
    }
    // Free camera pan (see `panDrag` above) — only when clicking truly empty board (not a token,
    // not while casting/AoE, where a click means something else).
    if (e.target !== e.currentTarget || e.button !== 0) return;
    if (castingSpell || castingMonsterSpell || aoe) return;
    startPan(e);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (panDrag.current) {
      const dx = e.clientX - panDrag.current.x;
      const dy = e.clientY - panDrag.current.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) panDrag.current.moved = true;
      pan.current = clampPan(panDrag.current.panX + dx, panDrag.current.panY + dy, zoomRef.current);
      if (boardRef.current) boardRef.current.style.transform = cameraTransform();
      return;
    }
    if (aoe && boardRef.current) {
      const r = boardRef.current.getBoundingClientRect();
      setAoeAim({ x: (e.clientX - r.left) / (CELL * zoom), y: (e.clientY - r.top) / (CELL * zoom) });
      return;
    }
    if (!drag.current) return;
    const rect = boardRef.current!.getBoundingClientRect();
    const x = (e.clientX - rect.left - drag.current.dx) / (CELL * zoom);
    const y = (e.clientY - rect.top - drag.current.dy) / (CELL * zoom);
    // Instant local feedback for the dragger — never waits on the network.
    setDragPos({ id: drag.current.id, x, y });
    // Everyone else's view of this token still comes from the synced store, so keep sending —
    // just not on every single pointer-move tick (that's what made dragging feel slow and let a
    // stale echo overtake a newer one). ~20/s is smooth enough for other viewers to follow.
    const now = performance.now();
    if (now - lastDragSendRef.current >= 50) {
      lastDragSendRef.current = now;
      send({ t: 'dragPreview', id: drag.current.id, x, y });
    }
    if ((map.snap ?? true) && !e.shiftKey) setGhost({ x: Math.round(x), y: Math.round(y) });
    else setGhost(null);
  }

  function onPointerUp(e: React.PointerEvent) {
    if (panDrag.current) {
      suppressBoardClick.current = panDrag.current.moved;
      panDrag.current = null;
      return;
    }
    setGhost(null);
    if (!drag.current) return;
    // Use the dragger's own local position, not the (possibly up-to-50ms-stale, throttled) store
    // one, so the final snap lands where the cursor actually let go, not where the last network
    // send happened to land.
    const token = tokens.find((t) => t.id === drag.current!.id);
    const last = dragPos?.id === drag.current.id ? dragPos : token;
    const id = drag.current.id;
    drag.current = null;
    if (last && token) {
      const snap = (map.snap ?? true) && !e.shiftKey;
      const to = snap ? { x: Math.max(0, Math.round(last.x)), y: Math.max(0, Math.round(last.y)) } : { x: Math.max(0, last.x), y: Math.max(0, last.y) };
      if (to.x === token.x && to.y === token.y) {
        setDragPos(null);
        return;
      }
      send({ t: 'updateToken', id, patch: to });
      settling.current = { id, x: token.x, y: token.y, until: Date.now() + 3000 };
      setDragPos({ id, ...to });
      window.setTimeout(() => {
        if (settling.current?.id === id && Date.now() >= settling.current.until) {
          settling.current = null;
          setDragPos((p) => (p?.id === id ? null : p));
        }
      }, 3050);
    } else {
      setDragPos(null);
    }
  }

  function onBoardDrop(e: React.DragEvent) {
    if (!boardRef.current) return;
    const sbId = e.dataTransfer.getData('text/statblock-id');
    const id = e.dataTransfer.getData('text/token-id');
    const sheetId = e.dataTransfer.getData('text/sheet-id');
    const libId = e.dataTransfer.getData('text/lib-id');
    if (!id && !sbId && !sheetId && !libId) return;
    e.preventDefault();
    const rect = boardRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.round((e.clientX - rect.left) / (CELL * zoom) - 0.5));
    const y = Math.max(0, Math.round((e.clientY - rect.top) / (CELL * zoom) - 0.5));
    if (sbId) {
      if (isDm) send({ t: 'spawnStatblock', id: sbId, x, y, rollHp: e.shiftKey });
      return;
    }
    if (sheetId) {
      send({ t: 'placeSheetToken', sheetId, x, y });
      return;
    }
    if (libId) {
      send({ t: 'tokenLibPlace', id: libId, x, y });
      return;
    }
    send({ t: 'copyToken', id, x, y });
  }

  function addToken() {
    send({
      t: 'addToken',
      token: {
        label: isDm ? 'Token' : (me?.name ?? 'Token'),
        x: Math.floor(map.cols / 2),
        y: Math.floor(map.rows / 2),
        color: me?.color,
      },
    });
  }

  return (
    <div className="battlemap">
      {/* Owlbear-style tool column down the left edge: icon buttons, drag trays open as flyouts
          to their right (one at a time; a tap elsewhere closes them). */}
      <div className="map-tools" ref={toolsRef}>
        <button className="mt-btn" onClick={addToken} title="Thêm token">
          <IconPawnPlus />
        </button>
        <label className="mt-btn" title="Tạo token từ ảnh: chọn ảnh → căn khung tròn → lưu (tự đổi sang WebP) và đặt lên bản đồ">
          <IconPortrait />
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) setMakerFile(f);
            }}
          />
        </label>
        {makerFile && (
          <TokenMaker
            file={makerFile}
            defaultFrame={isDm ? 'crimson' : 'gold'}
            onClose={() => setMakerFile(null)}
            onSave={(url, name) => {
              setMakerFile(null);
              send({
                t: 'addToken',
                token: {
                  label: name || (isDm ? 'Token' : (me?.name ?? 'Token')),
                  x: Math.floor(map.cols / 2),
                  y: Math.floor(map.rows / 2),
                  color: me?.color,
                  imageUrl: url,
                },
              });
            }}
          />
        )}
        <CharacterPalette />
        <TokenLibraryPalette />
        {isDm && <BestiaryPalette />}
        {isDm && <NpcPalette />}
        {isDm && (
          <details className="mt-item" {...MT_GROUP}>
            <summary className={`mt-btn ${map.fog?.enabled ? 'on' : ''}`} title="Fog & tầm nhìn: tường, cửa, đèn">
              <IconLantern />
            </summary>
            <div className="token-palette mt-flyout">
              <FogTools map={map} tool={fogTool} setTool={setFogTool} />
            </div>
          </details>
        )}
        {tokens.length > 0 && (
          <details className="mt-item" {...MT_GROUP}>
            <summary className="mt-btn" title="Kéo token để nhân bản">
              <IconPawns />
            </summary>
            <div className="token-palette mt-flyout">
              <div className="mt-flyout-title">⧉ Kéo để nhân bản</div>
              <div className="tp-list">
                {tokens
                  .filter((t) => isDm || !t.hidden)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="tp-chip"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/token-id', t.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      title={`Kéo "${t.label}" vào bản đồ để tạo bản sao`}
                    >
                      <span
                        className="tp-dot"
                        style={t.imageUrl ? { background: `center/cover url(${t.imageUrl})` } : { background: t.color }}
                      />
                      {t.label}
                    </div>
                  ))}
              </div>
            </div>
          </details>
        )}
        {isDm && (
          <>
            <span className="mt-sep" />
            <button
              className={`mt-btn ${groupMode ? 'on' : ''}`}
              onClick={() => (groupMode ? exitGroup() : setGroupMode(true))}
              title={groupMode ? 'Đang chọn nhóm init — bấm để thoát' : 'Chọn nhiều token để tung initiative'}
            >
              <IconSwords />
            </button>
            {map.dmBackgroundUrl && (
              <button
                className={`mt-btn ${showDmMap ? 'on' : ''}`}
                onClick={togglePlayerPreview}
                title={
                  showDmMap
                    ? 'Đang xem bản DM có nhãn (người chơi chỉ thấy bản không nhãn) — bấm để xem bản của người chơi'
                    : 'Đang xem bản của người chơi — bấm để về bản DM có nhãn'
                }
              >
                🏷
              </button>
            )}
            <details className="mt-item" {...MT_GROUP}>
              <summary className="mt-btn" title="Bản đồ & cảnh: lưới, ảnh nền, sương mù…">
                <IconCog />
              </summary>
              <div className="map-toolbar-wrap mt-flyout">
                <div className="mt-flyout-title">⚙ Bản đồ &amp; cảnh</div>
                <SceneBar />
                <MapToolbar />
              </div>
            </details>
          </>
        )}
      </div>

      {aoe && aoeView && (
        <div className="cover-warning cast-banner" onClick={cancelCast} title="Bấm để hủy">
          🔺 <strong>{aoe.label}</strong> · {aoe.spec.shape} {aoe.spec.size}ft —{' '}
          <strong>{aoeView.hitIds.length}</strong> mục tiêu trong vùng
          {aoe.casterTokenId && aoeView.hitIds.includes(aoe.casterTokenId) ? ' (gồm cả người dùng phép!)' : ''}
          {aoeView.clamped ? ` · đã kéo về giới hạn tầm ${aoe.rangeFeet}ft` : ''} — bấm bản đồ để xác nhận
          (Esc / bấm đây để hủy)
        </div>
      )}

      {castingSpell && (
        <div className="cover-warning cast-banner" onClick={cancelCast} title="Bấm để hủy">
          🪄 Ra <strong>{castingSpell.spell.name}</strong>
          {castingSpell.spell.range ? ` · tầm ${castingSpell.spell.range}` : ''}
          {castingSpell.spell.area ? ` · vùng ${castingSpell.spell.area}` : ''} — bấm token mục
          tiêu (Esc / bấm đây để hủy)
        </div>
      )}

      {castingMonsterSpell && (
        <div className="cover-warning cast-banner" onClick={cancelCast} title="Bấm để hủy">
          🪄 Ra <strong>{castingMonsterSpell.spell.name}</strong>
          {castingMonsterSpell.spell.range ? ` · tầm ${castingMonsterSpell.spell.range}` : ''}
          {castingMonsterSpell.spell.area ? ` · vùng ${castingMonsterSpell.spell.area}` : ''} — bấm token mục
          tiêu (Esc / bấm đây để hủy)
        </div>
      )}

      {isDm && tokens.some((t) => t.cover === 'total') && (
        <div className="cover-warning">
          ⚠ Che hoàn toàn (đừng đánh tầm xa):{' '}
          {tokens
            .filter((t) => t.cover === 'total')
            .map((t) => t.label)
            .join(', ')}
        </div>
      )}

      {isDm && groupSel.size > 0 && (
        <div className="group-init-bar">
          <span>{groupSel.size} token</span>
          <button
            onClick={() => {
              const npcIds = tokens.filter((t) => t.statblock).map((t) => t.id);
              setGroupSel(new Set(npcIds));
            }}
          >
            Chọn hết NPC
          </button>
          <button
            className="primary"
            onClick={() => {
              send({ t: 'rollInitiativeGroup', tokenIds: [...groupSel] });
              exitGroup();
            }}
          >
            Tung initiative nhóm
          </button>
          <button className="link" onClick={exitGroup}>
            Bỏ chọn
          </button>
        </div>
      )}

      <div
        className="board-scroll"
        ref={boardScrollRef}
        // Move/up live on the viewport (not the board) so a pan started on the empty dark area
        // around the map works too; board + token pointer events bubble up here.
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerDownCapture={(e) => {
          // Middle mouse button pans from anywhere — even over a token or zone.
          if (e.button !== 1) return;
          e.preventDefault();
          e.stopPropagation();
          startPan(e);
        }}
        onPointerDown={(e) => {
          // Left-drag on the empty area outside the board pans as well.
          if (e.target !== e.currentTarget || e.button !== 0) return;
          startPan(e);
        }}
        onClick={(e) => {
          if (e.target !== e.currentTarget) return;
          if (suppressBoardClick.current) suppressBoardClick.current = false;
          else setSelected(null);
        }}
      >
        <MoonRiseLayer />
        <MoonRiseLayer slot={2} />
        <CinematicLayer />
        <LevelUpLayer />
        <div
          ref={boardRef}
          className="board"
          style={{
            width: map.cols * CELL,
            height: map.rows * CELL,
            backgroundImage: boardImage ? `url(${boardImage})` : undefined,
            backgroundSize: '100% 100%',
            transform: cameraTransform(),
            transformOrigin: '0 0',
            // lets overlays (zone outlines/chips) keep a constant on-screen size at any zoom
            ['--inv-zoom' as string]: 1 / (zoom || 1),
          }}
          onPointerDown={onBoardPointerDown}
          onPointerDownCapture={(e) => {
            if (!aoe || !aoeView) return;
            e.stopPropagation();
            e.preventDefault();
            confirmAoe(aoeView.hitIds, aoeView.where);
          }}
          onDragOver={(e) => {
            const types = e.dataTransfer.types;
            if (types.includes('text/token-id') || types.includes('text/statblock-id') || types.includes('text/sheet-id') || types.includes('text/lib-id')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={onBoardDrop}
          onClick={(e) => {
            if (suppressBoardClick.current) {
              suppressBoardClick.current = false; // was a pan, not a click — don't deselect
              return;
            }
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          {map.showGrid && (
            <div
              className="grid-overlay"
              style={{ backgroundSize: `${CELL}px ${CELL}px` }}
            />
          )}

          {ghost && (
            <div
              className="snap-ghost"
              style={{ left: ghost.x * CELL, top: ghost.y * CELL, width: CELL, height: CELL }}
            />
          )}

          {moveInfo && activeToken && (
            <>
              <div
                className={`move-range ${moveInfo.used > moveInfo.budget ? 'over' : ''}`}
                style={{
                  left: (moveInfo.anchor.x - moveInfo.cells) * CELL,
                  top: (moveInfo.anchor.y - moveInfo.cells) * CELL,
                  width: (SIZE_CELLS[activeToken.size] + moveInfo.cells * 2) * CELL,
                  height: (SIZE_CELLS[activeToken.size] + moveInfo.cells * 2) * CELL,
                }}
              />
              <div
                className="move-badge"
                style={{ left: activeToken.x * CELL, top: activeToken.y * CELL - 20 }}
              >
                {moveInfo.used}/{moveInfo.budget} ft
              </div>
            </>
          )}

          {aoe && aoeView && (
            <>
              {aoe.anchor === 'point' && aoe.rangeFeet && aoeView.cCentre ? (
                <div
                  className="cast-range"
                  style={{
                    left: aoeView.cCentre.x * CELL - (aoe.rangeFeet / FEET_PER_CELL) * CELL,
                    top: aoeView.cCentre.y * CELL - (aoe.rangeFeet / FEET_PER_CELL) * CELL,
                    width: (aoe.rangeFeet / FEET_PER_CELL) * CELL * 2,
                    height: (aoe.rangeFeet / FEET_PER_CELL) * CELL * 2,
                  }}
                />
              ) : null}
              <svg className="aoe-layer" width={map.cols * CELL} height={map.rows * CELL}>
                {aoeView.geo.kind === 'circle' ? (
                  <circle
                    className="aoe-shape"
                    cx={aoeView.geo.cx * CELL}
                    cy={aoeView.geo.cy * CELL}
                    r={aoeView.geo.r * CELL}
                  />
                ) : (
                  <polygon
                    className="aoe-shape"
                    points={aoeView.geo.pts.map((p) => `${p.x * CELL},${p.y * CELL}`).join(' ')}
                  />
                )}
              </svg>
            </>
          )}

          {(hazards ?? []).some((h) => h.area) && (
            <svg className="aoe-layer hazard-layer" width={map.cols * CELL} height={map.rows * CELL}>
              {(hazards ?? []).filter((h) => h.area).map((h) => {
                const g = aoeGeometry(h.area!.spec, h.area!.anchor, h.area!.origin, h.area!.aim, h.area!.span ?? 1);
                return g.kind === 'circle' ? (
                  <circle key={h.id} className={`hazard-shape ${h.blindInside ? 'dark' : ''}`} cx={g.cx * CELL} cy={g.cy * CELL} r={g.r * CELL}>
                    <title>{h.label}</title>
                  </circle>
                ) : (
                  <polygon key={h.id} className={`hazard-shape ${h.blindInside ? 'dark' : ''}`} points={g.pts.map((p) => `${p.x * CELL},${p.y * CELL}`).join(' ')}>
                    <title>{h.label}</title>
                  </polygon>
                );
              })}
            </svg>
          )}
          {(hazards ?? []).filter((h) => !h.area).map((h) => (
            <div
              key={h.id}
              className="hazard-ring"
              title={`${h.label}: save ${h.save.toUpperCase()} DC ${h.dc}, ${h.dice} ${h.type} — tới đầu lượt sau của người ra phép`}
              style={{
                left: h.cx * CELL - (h.radiusFt / FEET_PER_CELL) * CELL,
                top: h.cy * CELL - (h.radiusFt / FEET_PER_CELL) * CELL,
                width: (h.radiusFt / FEET_PER_CELL) * CELL * 2,
                height: (h.radiusFt / FEET_PER_CELL) * CELL * 2,
              }}
            >
              <span>{h.label}</span>
            </div>
          ))}
          {pickPoint &&
            (() => {
              const a = tokens.find((t) => t.id === pickPoint.anchorTokenId);
              if (!a) return null;
              const r = (pickPoint.maxFeet / FEET_PER_CELL + SIZE_CELLS[a.size] / 2) * CELL;
              return (
                <div
                  className="cast-range pick-range"
                  style={{
                    left: (a.x + SIZE_CELLS[a.size] / 2) * CELL - r,
                    top: (a.y + SIZE_CELLS[a.size] / 2) * CELL - r,
                    width: r * 2,
                    height: r * 2,
                  }}
                />
              );
            })()}
          {castRing && (
            <div
              className="cast-range"
              style={{
                left:
                  (castRing.tk.x + SIZE_CELLS[castRing.tk.size] / 2) * CELL - castRing.radiusPx,
                top:
                  (castRing.tk.y + SIZE_CELLS[castRing.tk.size] / 2) * CELL - castRing.radiusPx,
                width: castRing.radiusPx * 2,
                height: castRing.radiusPx * 2,
              }}
            />
          )}

          {zones.map((z) => {
            // Zones are click targets with a faint outline (stronger on hover). Over the DM's labelled
            // map the printed label names it; on any other image a small code chip does.
            const chip = !showDmMap && (z.code || z.name);
            return (
              <div
                key={z.id}
                className="zone-rect hotspot"
                style={{
                  left: z.x * CELL,
                  top: z.y * CELL,
                  width: z.w * CELL,
                  height: z.h * CELL,
                }}
                onPointerDown={(e) => {
                  // A zone sits on top of the board and would otherwise swallow the drag-to-pan
                  // gesture whenever it starts over one — let it pan too, same as empty board (see
                  // `panDrag`); `onClick` below only opens the popup when it wasn't actually a drag.
                  if (castingSpell || castingMonsterSpell || aoe || e.button !== 0) return;
                  e.stopPropagation();
                  startPan(e);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (suppressBoardClick.current) {
                    suppressBoardClick.current = false;
                    return;
                  }
                  if (castingSpell || groupMode || aoe) return;
                  setZonePopup({ kind: 'existing', zone: z });
                }}
                title={`${z.code ? z.code + ' — ' : ''}${z.name}`}
              >
                {chip && <span className="zone-chip hotspot-chip">{z.code || z.name}</span>}
              </div>
            );
          })}

          {tokens
            .filter((t) => t.godsBaneBlade && godsBaneAwake)
            .map((t) => {
              // God's Bane aura: the 5 ft ring of squares around the blade.
              const px = dragPos?.id === t.id ? dragPos.x : (dragPreviews[t.id]?.x ?? t.x);
              const py = dragPos?.id === t.id ? dragPos.y : (dragPreviews[t.id]?.y ?? t.y);
              const span = Math.max(1, SIZE_CELLS[t.size]);
              return (
                <div
                  key={`aura-${t.id}`}
                  className="gb-aura"
                  title="Hào quang God's Bane (5 ft)"
                  style={{ left: (px - 1) * CELL, top: (py - 1) * CELL, width: (span + 2) * CELL, height: (span + 2) * CELL }}
                />
              );
            })}

          {tokens
            .filter((t) => (isDm || !t.hidden) && !fogHides(t))
            .map((t) => {
              const span = SIZE_CELLS[t.size];
              // While this token is the one being dragged, follow the local (instant) position
              // instead of the throttled store one — see `dragPos`.
              const px = dragPos?.id === t.id ? dragPos.x : (dragPreviews[t.id]?.x ?? t.x);
              const py = dragPos?.id === t.id ? dragPos.y : (dragPreviews[t.id]?.y ?? t.y);
              return (
                <div
                  key={t.id}
                  className={`token ${selected === t.id ? 'sel' : ''} ${
                    groupSel.has(t.id) ? 'group-sel' : ''
                  } ${t.hidden ? 'hidden' : ''} ${
                    t.cover === 'total' ? 'cover-total' : ''
                  } ${aoeView?.hitIds.includes(t.id) ? 'aoe-hit' : ''} ${t.godsBaneBlade ? 'tk-blade' : ''} ${
                    t.baneSlain ? 'tk-slain' : t.downedUndying ? 'tk-downed' : ''
                  }`}
                  style={{
                    left: px * CELL,
                    top: py * CELL,
                    width: span * CELL - 4,
                    height: span * CELL - 4,
                    background: t.imageUrl ? `center/cover url(${t.imageUrl})` : t.color,
                  }}
                  onPointerDown={(e) => {
                    if (e.button === 2) return; // right-click handled by onContextMenu
                    // touch: a second tap on the same token within 350 ms opens its menu
                    if (e.pointerType === 'touch' && !castingSpell && !castingMonsterSpell && !groupMode) {
                      const prev = lastTap.current;
                      const now = Date.now();
                      if (prev && prev.id === t.id && now - prev.at < 350) {
                        lastTap.current = null;
                        drag.current = null;
                        setTokenMenu({ tokenId: t.id, x: e.clientX, y: e.clientY });
                        return;
                      }
                      lastTap.current = { id: t.id, at: now };
                    }
                    onPointerDown(e, t);
                  }}
                  onContextMenu={(e) => {
                    // the token's own menu instead of the browser's (link to a character, copy, hide, delete)
                    e.preventDefault();
                    if (castingSpell || castingMonsterSpell || groupMode || STREAM_MODE) return;
                    // press-and-hold on a touch screen: the finger was on the token, not dragging it
                    drag.current = null;
                    setDragPos(null);
                    setTokenMenu({ tokenId: t.id, x: e.clientX, y: e.clientY });
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  title={t.label}
                >
                  {!t.imageUrl && <span className="tk-initial">{t.label.slice(0, 2)}</span>}
                  {t.cover && t.cover !== 'none' && (
                    <span
                      className="tk-cover"
                      title={
                        t.cover === 'total'
                          ? 'Che hoàn toàn'
                          : t.cover === 'half'
                            ? 'Nửa che (+2 AC)'
                            : '3/4 che (+5 AC)'
                      }
                    >
                      {t.cover === 'total' ? '🛡!' : t.cover === 'half' ? '🛡½' : '🛡¾'}
                    </span>
                  )}
                  {(t.effects?.length || t.concentration) && (
                    <span
                      className="tk-effects"
                      title={[
                        t.concentration ? `🧠 ${t.concentration.name}` : '',
                        ...(t.effects ?? []).map((e) => e.name),
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    >
                      {t.concentration ? '🧠' : ''}
                      {t.effects?.length ? `✦${t.effects.length}` : ''}
                    </span>
                  )}
                  {(t.downedUndying || t.baneSlain) && (
                    <span
                      className="tk-undying"
                      title={t.baneSlain ? "Chết vĩnh viễn (God's Bane)" : 'Bất diệt — đang gục, hồi lại khi nghỉ dài'}
                    >
                      {t.baneSlain ? '☠' : '💀'}
                    </span>
                  )}
                  {(t.baneLayers || t.baneMortal) && (
                    <span
                      className="tk-bane"
                      title={`God's Bane: ${t.baneLayers ?? 0} tầng thần tính bị bóc${t.baneMortal ? ' · bất tử bị phá' : ''}`}
                    >
                      🗡{t.baneLayers ?? 0}
                      {t.baneMortal ? '☠' : ''}
                    </span>
                  )}
                  {typeof t.currentHp === 'number' && typeof t.maxHp === 'number' && (
                    <div className="tk-hpbar">
                      <div
                        style={{
                          width: `${Math.max(0, Math.min(100, (t.currentHp / t.maxHp) * 100))}%`,
                        }}
                      />
                    </div>
                  )}
                  {t.healthTier && HEALTH_TIER_VI[t.healthTier].icon && (
                    <span className="tk-tier" title={`Tình trạng: ${HEALTH_TIER_VI[t.healthTier].text}`}>
                      {HEALTH_TIER_VI[t.healthTier].icon}
                    </span>
                  )}
                  <span className="tk-label">{t.label}</span>
                </div>
              );
            })}

          {(map.roofs ?? []).map((r) => {
            const forced = map.roofOverride?.[r.id];
            const open = forced ? forced === 'open' : roofHasPc(r);
            return (
              <img
                key={`roof-${r.id}`}
                className={`map-roof ${open ? 'open' : ''} ${isDm ? 'dm' : ''}`}
                src={r.url}
                alt=""
                draggable={false}
                style={{ left: r.x * CELL, top: r.y * CELL, width: r.w * CELL, height: r.h * CELL }}
              />
            );
          })}
          {isDm &&
            (map.roofs ?? []).map((r) => {
              const forced = map.roofOverride?.[r.id];
              const next = !forced ? 'open' : forced === 'open' ? 'closed' : undefined;
              return (
                <button
                  key={`roofchip-${r.id}`}
                  className={`roof-chip ${forced ?? 'auto'}`}
                  style={{ left: r.area.x * CELL + 4, top: r.area.y * CELL + 4 }}
                  title={`${r.name} — bấm để đổi: tự động → luôn mở → luôn đóng`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const o = { ...(map.roofOverride ?? {}) };
                    if (next) o[r.id] = next;
                    else delete o[r.id];
                    send({ t: 'updateMap', patch: { roofOverride: o } });
                  }}
                >
                  🏠 {forced === 'open' ? 'mở' : forced === 'closed' ? 'đóng' : 'tự động'}
                </button>
              );
            })}

          <DiceLayer />
          <NatMomentLayer />
          <VfxLayer cell={CELL} tokens={tokens} visible={(t) => (isDm || !t.hidden) && !fogHides(t)} />
          {vision && <FogCanvas map={map} vision={vision} cell={CELL} isDm={isDm} />}
          <WallLayer map={map} cell={CELL} isDm={isDm} tool={fogTool} vision={vision} />

          {diceTray.entries.length > 0 && (
            <div className="dice-tray">
              {diceTray.entries.slice(-6).map((d) => (
                <div key={d.id} className="tray-die" title={`${d.actorName}: ${d.notation}`}>
                  <span className="tray-faces">{d.faces.join(' ')}</span>
                  <strong>{d.total}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className={selectedToken && inspectorDock === 'right' ? "zoom-controls beside-inspector" : "zoom-controls"}>
        <button title="Thu nhỏ (cuộn chuột để zoom quanh con trỏ; kéo chỗ trống hoặc giữ chuột giữa để di chuyển bản đồ)" onClick={() => zoomBy(1 / 1.1)}>
          −
        </button>
        <button title="Đặt lại 100% (giữ chỗ đang xem ở giữa)" onClick={() => zoomTo(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button title="Phóng to (cuộn chuột để zoom quanh con trỏ; kéo chỗ trống hoặc giữ chuột giữa để di chuyển bản đồ)" onClick={() => zoomBy(1.1)}>
          +
        </button>
        <button title="Vừa khung: thấy cả bản đồ và căn giữa" onClick={fitToView}>
          ⛶
        </button>
      </div>
      <DddiceCanvas />

      {tokenMenu && (
        <TokenContextMenu menu={tokenMenu} onClose={() => setTokenMenu(null)} onInspect={(id) => setSelected(id)} />
      )}
      {isDm && !STREAM_MODE && <ScenePartyBanner />}

      {selectedToken && (
        <TokenInspector
          key={selectedToken.id}
          token={selectedToken}
          onClose={() => setSelected(null)}
          inGroup={groupSel.has(selectedToken.id)}
          onToggleGroup={() => toggleGroup(selectedToken.id)}
        />
      )}

      {isDm && (
        <ZonePopup
          key={zonePopup?.kind === 'existing' ? zonePopup.zone.id : zonePopup?.kind === 'new' ? 'new' : 'none'}
          state={zonePopup}
          onClose={() => setZonePopup(null)}
          onSave={(zone: MapZone) => {
            send({ t: 'zoneUpsert', zone });
            setZonePopup(null);
          }}
          onDelete={(id: string) => {
            send({ t: 'zoneRemove', id });
            setZonePopup(null);
          }}
        />
      )}
    </div>
  );
}

function MapToolbar() {
  const room = useStore((s) => s.room)!;
  const send = useStore((s) => s.send);
  const { map } = room;
  const zones = room.zones ?? [];
  const [aspect, setAspect] = useState<number | null>(null);

  const mapId = mapIdFromBackgroundUrl(map.backgroundUrl);
  const layout = mapId ? ZONE_LAYOUTS[mapId] : undefined;
  const here = zonesForMap(zones, mapId);
  const missingRooms = layout ? layout.rooms.filter((r) => !here.some((z) => z.code === r.code)) : [];
  const hotspotsHere = here.filter((z) => z.hotspot);
  const otherMapZones = zones.filter((z) => !here.includes(z));
  function removeZones(list: MapZone[], what: string) {
    if (!list.length || !window.confirm(`Gỡ ${list.length} ${what}? (Vẽ lại được bằng nút Nạp mã vùng.)`)) return;
    for (const z of list) send({ t: 'zoneRemove', id: z.id });
  }

  /** One-click fill-in for a map we already have a book-keyed layout for (see
   *  `zoneLayouts.local.json`, see campaignData.ts) — pulls each room's code/coords from the layout and its
   *  name/read-aloud/DM notes from the zone library (`ZONE_LIBRARY`), same source `ZonePopup`'s
   *  own search box uses. Coordinates are hand-estimated off the book's own numbered map, so
   *  they're close but not pixel-perfect — nudge a zone's X/Y/Rộng/Cao in its popup if needed. */
  function importKnownZones() {
    if (!layout) return;
    for (const r of missingRooms) {
      const lib = ZONE_LIBRARY.find((e) => e.code === r.code && e.chapter === layout.chapter);
      send({
        t: 'zoneUpsert',
        zone: {
          id: nanoIdish(),
          name: lib?.name ?? r.name ?? r.code,
          code: r.code,
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          color: '#8a5a3b',
          readAloud: lib?.readAloud ?? '',
          dmNotes: lib?.dmNotes ?? '',
          source: lib?.source,
          ...(r.hotspot ? { hotspot: true } : {}),
          mapId: mapId ?? undefined,
        },
      });
    }
  }

  const [dmProbe, setDmProbe] = useState('');
  /** Look for the pack's labelled copy next to the players' image ("x_gm.webp" / "x_marked.webp"). */
  async function findDmCopy() {
    const bg = map.backgroundUrl;
    if (!bg) return;
    setDmProbe('Đang tìm…');
    for (const url of dmMapCandidates(bg)) {
      try {
        const r = await fetch(url, { method: 'HEAD', credentials: 'same-origin' });
        if (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/')) {
          send({ t: 'updateMap', patch: { dmBackgroundUrl: url } });
          setDmProbe('');
          return;
        }
      } catch {
        /* try the next name */
      }
    }
    setDmProbe('Không thấy bản có nhãn (_gm / _marked) cạnh ảnh nền này');
  }

  // Auto grid: keep rows in step with the background's aspect ratio.
  function loadAspect(url: string | undefined) {
    if (!url) return setAspect(null);
    const img = new Image();
    img.onload = () => setAspect(img.naturalWidth / img.naturalHeight);
    img.src = url;
  }
  function setCols(cols: number) {
    const patch: { cols: number; rows?: number } = { cols };
    if (aspect) patch.rows = Math.max(2, Math.round(cols / aspect));
    send({ t: 'updateMap', patch });
  }

  return (
    <div className="map-toolbar">
      <ImageField
        label="Nền bản đồ"
        value={map.backgroundUrl}
        onChange={(url) => {
          send({ t: 'updateMap', patch: { backgroundUrl: url } });
          loadAspect(url);
        }}
      />
      <ImageField
        label="Nền DM (có nhãn, người chơi không thấy)"
        value={map.dmBackgroundUrl}
        onChange={(url) => send({ t: 'updateMap', patch: { dmBackgroundUrl: url ?? '' } })}
      />
      {!map.dmBackgroundUrl && map.backgroundUrl && dmMapCandidates(map.backgroundUrl).length > 0 && (
        <button className="link" title="Tìm bản _gm / _marked cùng tên với ảnh nền" onClick={findDmCopy}>
          🏷 Dùng bản GM có nhãn
        </button>
      )}
      {dmProbe && <span className="muted">{dmProbe}</span>}
      <label>
        Ô ngang
        <input
          type="number"
          min={4}
          max={80}
          value={map.cols}
          onChange={(e) => setCols(Number(e.target.value))}
        />
      </label>
      <label>
        Ô dọc
        <input
          type="number"
          min={4}
          max={80}
          value={map.rows}
          onChange={(e) => send({ t: 'updateMap', patch: { rows: Number(e.target.value) } })}
        />
      </label>
      {aspect && (
        <button
          className="link"
          title="Tính lại số ô dọc theo tỉ lệ ảnh nền"
          onClick={() => setCols(map.cols)}
        >
          ⤢ tự chia ô
        </button>
      )}
      <label className="chk">
        <input
          type="checkbox"
          checked={map.showGrid}
          onChange={(e) => send({ t: 'updateMap', patch: { showGrid: e.target.checked } })}
        />
        Lưới
      </label>
      <label className="chk">
        <input
          type="checkbox"
          checked={map.snap ?? true}
          onChange={(e) => send({ t: 'updateMap', patch: { snap: e.target.checked } })}
        />
        Snap (giữ Shift để tắt tạm)
      </label>
      {layout && missingRooms.length > 0 && (
        <button
          className="link"
          title="Tự tạo vùng H1, H2… theo tọa độ ước lượng từ bản đồ gốc trong sách — bấm vào từng vùng sau đó để chỉnh lại vị trí/kích thước nếu lệch"
          onClick={importKnownZones}
        >
          📥 Nạp {missingRooms.length} mã vùng có sẵn cho bản đồ này
        </button>
      )}
      {hotspotsHere.length > 0 && (
        <button
          className="link"
          title="Xóa các ghim nhãn (vùng tàng hình đặt trên chữ in) của bản đồ đang mở; vùng anh tự vẽ giữ nguyên"
          onClick={() => removeZones(hotspotsHere, 'ghim nhãn của bản đồ này')}
        >
          🧹 Gỡ {hotspotsHere.length} ghim nhãn
        </button>
      )}
      {otherMapZones.length > 0 && (
        <button
          className="link"
          title="Các vùng/ghim được nạp cho bản đồ khác: đang ẩn (không hiện trên bản đồ này), bấm để xóa hẳn khỏi cảnh"
          onClick={() => removeZones(otherMapZones, 'vùng/ghim của bản đồ khác (đang ẩn)')}
        >
          🧹 Gỡ {otherMapZones.length} ghim của bản đồ cũ
        </button>
      )}
    </div>
  );
}

/** DM scene switcher: create / rename / duplicate / delete / activate scenes. */
function SceneBar() {
  const scenes = useStore((s) => s.room?.scenes ?? []);
  const activeId = useStore((s) => s.room?.activeSceneId);
  const send = useStore((s) => s.send);
  return (
    <div className="scene-bar">
      {scenes.map((sc) => (
        <div key={sc.id} className={`scene-chip ${sc.id === activeId ? 'on' : ''}`}>
          <button
            className="scene-name"
            onClick={() => send({ t: 'sceneActivate', id: sc.id })}
            onDoubleClick={() => {
              const name = prompt('Tên cảnh', sc.name);
              if (name) send({ t: 'sceneRename', id: sc.id, name });
            }}
            title="Bấm để mở · bấm đúp để đổi tên"
          >
            {sc.name} <em>({sc.tokens.length})</em>
          </button>
          <button
            className="link"
            title="Nhân bản"
            onClick={() => send({ t: 'sceneDuplicate', id: sc.id })}
          >
            ⧉
          </button>
          {scenes.length > 1 && (
            <button
              className="link"
              title="Xóa cảnh"
              onClick={() => {
                if (confirm(`Xóa cảnh "${sc.name}"?`)) send({ t: 'sceneDelete', id: sc.id });
              }}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      <button className="link" onClick={() => send({ t: 'sceneCreate' })}>
        + cảnh
      </button>
    </div>
  );
}

/** Active-effects editor on a token: conditions, spell riders, concentration. */
function EffectsPanel({ token }: { token: Token }) {
  const applyEffect = useStore((s) => s.applyEffect);
  const removeEffect = useStore((s) => s.removeEffect);
  const clearConcentration = useStore((s) => s.clearConcentration);
  const [cond, setCond] = useState<ConditionType | ''>('');
  const [name, setName] = useState('');
  const effects = token.effects ?? [];

  function add(e: Partial<ActiveEffect> & { name: string }) {
    applyEffect(token.id, {
      id: '',
      sourceTokenId: undefined,
      ...e,
    } as ActiveEffect);
    setName('');
    setCond('');
  }

  return (
    <details className="def-details" open={effects.length > 0 || !!token.concentration}>
      <summary>
        Hiệu ứng {effects.length > 0 ? `(${effects.length})` : ''}
        {token.concentration ? ' · 🧠' : ''}
      </summary>

      {token.concentration && (
        <p className="hint">
          Đang tập trung: <strong>{token.concentration.name}</strong>{' '}
          <button className="link" onClick={() => clearConcentration(token.id)}>
            hủy
          </button>
        </p>
      )}

      <div className="eff-list">
        {effects.map((e) => (
          <span key={e.id} className="eff-chip">
            {e.name}
            {e.condition ? ` · ${CONDITION_VI[e.condition]}` : ''}
            {e.rider ? ` +${e.rider.dice} ${e.rider.type}` : ''}
            {e.concentration ? ' 🧠' : ''}
            {e.save ? ` · save ${e.save.ability.toUpperCase()} DC${e.save.dc}` : ''}
            {e.escapeDc ? (
              <button
                className="link eff-escape"
                title={`Dùng action: Athletics/Acrobatics vs DC ${e.escapeDc}`}
                onClick={() => {
                  if (!useStore.getState().spendEconomy(token.id, 'action')) return;
                  useStore.getState().send({ t: 'escapeGrapple', tokenId: token.id, effectId: e.id });
                }}
              >
                🤸 thoát DC{e.escapeDc}
              </button>
            ) : null}
            <button className="link" onClick={() => removeEffect(token.id, e.id)}>
              ✕
            </button>
          </span>
        ))}
      </div>

      <div className="eff-add">
        <select
          value=""
          onChange={(e) => {
            const p = RIDER_PRESETS.find((x) => x.name === e.target.value);
            if (p) add({ name: p.name, rider: p.rider, concentration: p.concentration });
          }}
        >
          <option value="">+ chiêu có sẵn…</option>
          {RIDER_PRESETS.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} ({p.rider.dice})
            </option>
          ))}
        </select>
        <button
          className="link"
          title="Homebrew — Bracer of Brutality: Necrotic = WIS mod (tối thiểu 1), không thể giảm/tránh, nếu không gây sát thương lượt này"
          onClick={() =>
            add({ name: 'Nguyền: Vòng tay Bạo lực', cursedNoHitSelfDamage: { ability: 'wis' } })
          }
        >
          + nguyền Vòng tay Bạo lực
        </button>
        <button
          className="link"
          title="Rơi từ trên cao (SRD): 1d6 bludgeoning mỗi 10 ft, tối đa 20d6, chạm đất bị prone. Trait giảm sát thương / không ngã được tự tính."
          onClick={() => {
            const v = window.prompt(`${token.label} rơi bao nhiêu ft?`, '20');
            const feet = Number(v);
            if (!v || !Number.isFinite(feet) || feet <= 0) return;
            useStore.getState().send({ t: 'fall', tokenId: token.id, feet });
          }}
        >
          🪂 Rơi…
        </button>
        <button
          className="link"
          title="Suy yếu: đòn của nó không cộng chỉ số vào sát thương (server tự trừ). Gỡ tay khi hết."
          onClick={() => add({ name: 'Suy yếu', weakened: true, note: 'Đòn không cộng chỉ số vào sát thương' })}
        >
          + Suy yếu
        </button>
        <select value={cond} onChange={(e) => setCond(e.target.value as ConditionType | '')}>
          <option value="">+ trạng thái…</option>
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {CONDITION_VI[c]}
            </option>
          ))}
        </select>
        {cond && (
          <button
            className="link"
            onClick={() => add({ name: CONDITION_VI[cond], condition: cond })}
          >
            thêm {CONDITION_VI[cond]}
          </button>
        )}
        <span className="eff-custom">
          <input
            placeholder="hiệu ứng tự đặt"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {name.trim() && (
            <button className="link" onClick={() => add({ name: name.trim() })}>
              thêm
            </button>
          )}
        </span>
      </div>
    </details>
  );
}

function TokenInspector({
  token,
  onClose,
  inGroup,
  onToggleGroup,
}: {
  token: Token;
  onClose: () => void;
  inGroup: boolean;
  onToggleGroup: () => void;
}) {
  const send = useStore((s) => s.send);
  const attackRoll = useStore((s) => s.attackRoll);
  const damageRoll = useStore((s) => s.damageRoll);
  const rollDice = useStore((s) => s.rollDice);
  const bestiary = useStore((s) => s.room?.bestiary ?? []);
  const openBestiary = useStore((s) => s.openBestiary);
  const resetTokenMove = useStore((s) => s.resetTokenMove);
  const tokenDash = useStore((s) => s.tokenDash);
  const isDm = useStore((s) => s.isDm());
  const meId = useStore((s) => s.participantId);
  const tokens = useStore((s) => s.room?.tokens ?? []);
  const sheets = useStore((s) => s.room?.sheets ?? []);
  const initiative = useStore((s) => s.room?.initiative);
  const beginMonsterCast = useStore((s) => s.beginMonsterCast);
  const dock = useInspectorDock();
  const dockRoomy = useMediaQuery('(min-width: 1200px)');
  // docked at the bottom, its height lifts the initiative band (HudBottom) to sit just above it
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rootRef.current;
    const root = document.documentElement.style;
    if (!el || dock !== 'bottom') {
      root.removeProperty('--insp-bottom-h');
      return;
    }
    const sync = () => root.setProperty('--insp-bottom-h', `${Math.ceil(el.offsetHeight + 8)}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty('--insp-bottom-h');
    };
  }, [dock]);
  const mySheets = sheets.filter((s) => isDm || s.ownerId === meId);
  const linkedSheet = sheets.find((s) => s.tokenId === token.id) ?? null;
  // this player's own character on this map (not the token being looked at)
  const myFighter = sheets.find((s) => s.ownerId === meId && s.tokenId !== token.id && tokens.some((t) => t.id === s.tokenId));
  const [atkName, setAtkName] = useState('Đòn đánh');
  const [atkBonus, setAtkBonus] = useState('5');
  const [dmg, setDmg] = useState('1d8+3');
  const [dmgType, setDmgType] = useState<string | undefined>(undefined);
  const [attackerId, setAttackerId] = useState('');
  const [sbTargetId, setSbTargetId] = useState('');
  const [sbRollMode, setSbRollMode] = useState<RollMode>('normal');
  const [spellPickerOpen, setSpellPickerOpen] = useState(false);
  const [spellSearch, setSpellSearch] = useState('');
  // Multiattack planner (per swing: which attack, which target) and the multi-target picker
  const [plan, setPlan] = useState<{ actionId: string; rows: { actionId: string; targetId: string }[] } | null>(null);
  const [multiPick, setMultiPick] = useState<{ actionId: string; ids: string[] } | null>(null);
  const [rolledLoot, setRolledLoot] = useState<Currency | null>(null);
  const [lootTargetSheetId, setLootTargetSheetId] = useState('');
  // Everything that isn't the stat block (status: cover, exhaustion, effects…; set-up: look, visibility,
  // bestiary sync…) folds into two panels opened from the header, so the stat block reads as one card.
  const [panel, setPanel] = useState<'status' | 'setup' | null>(() => {
    try {
      const v = localStorage.getItem('dnd.inspPanel');
      return v === 'status' || v === 'setup' ? v : null;
    } catch {
      return null;
    }
  });
  const togglePanel = (p: 'status' | 'setup') =>
    setPanel((cur) => {
      const next = cur === p ? null : p;
      try {
        localStorage.setItem('dnd.inspPanel', next ?? '');
      } catch {
        /* storage blocked */
      }
      return next;
    });
  // monster d20 tests carry the token's Exhaustion (PCs get it through their sheet bonuses)
  // light-dependent traits (Sunlight Sensitivity…) and Aversion-style effects put its d20s at disadvantage
  const sceneLight = useStore((s) => s.room?.light);
  const skyMoon = useStore((s) => s.room?.moon);
  const hereLight = lightAt({ light: sceneLight, moon: skyMoon }, token);
  const envLight = token.statblock ? activeLightRules(monsterMechanics(token.statblock), hereLight) : { rules: [], attack: [], check: [], save: [] };
  const envWhy = (k: 'attack' | 'check' | 'save') => [...envLight[k], ...(token.effects ?? []).filter((e) => e.rollDisadvantage?.includes(k)).map((e) => e.name)];
  const sbMode = (k: 'attack' | 'check' | 'save'): RollMode => {
    if (!envWhy(k).length) return sbRollMode;
    return sbRollMode === 'advantage' ? 'normal' : 'disadvantage';
  };
  const sbd20 = (mod: number, k: 'attack' | 'check' | 'save' = 'check') => d20Check(mod + exhaustionPenalty(token.exhaustion), sbMode(k));
  const mtag =
    sbRollMode === 'advantage' ? ' (lợi thế)' : sbRollMode === 'disadvantage' ? ' (bất lợi)' : '';
  const etag = (k: 'attack' | 'check' | 'save') => (envWhy(k).length ? ` [bất lợi: ${envWhy(k).join(', ')}]` : '');
  // initiative advantage from its traits ("advantage on its initiative roll")
  const legendary = legendaryInfo(token.statblock);
  const initWhy = token.statblock
    ? initiativeAdvantageWhy(monsterMechanics(token.statblock), {
        conditions: tokenConditions(token),
        sameKindWithin: (ft) =>
          tokens.some((o) => o.id !== token.id && o.statblock?.name === token.statblock?.name && !(typeof o.currentHp === 'number' && o.currentHp <= 0) && edgeFeet(o, tokenSpan(o), token, tokenSpan(token)) <= ft),
      })
    : [];
  const initMode = (): RollMode => {
    const m = sbMode('check');
    if (!initWhy.length) return m;
    return m === 'disadvantage' ? 'normal' : 'advantage';
  };

  useEffect(() => {
    if (!spellPickerOpen) return;
    function onDown(e: MouseEvent) {
      const el = e.target as HTMLElement;
      if (el.closest('.monster-spell-picker') || el.closest('.spell-picker-toggle')) return;
      setSpellPickerOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSpellPickerOpen(false);
    }
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [spellPickerOpen]);

  const sb = token.statblock;
  // the moon in the sky gives some monsters extra actions (shown after their own)
  const moonRoom = useStore((s) => s.room);
  const moonActs = sb && !linkedSheet ? moonActionsFor(moonRoom?.moon?.key, moonSubjectOf(token, moonRoom)) : [];
  const canSeeStatblock = sb && (isDm || token.controllerId === meId);
  // features the app runs by itself (monster mechanics) get a ⚙ badge
  const autoFeatures = automatedFeatures(linkedSheet ? [] : monsterMechanics(sb));
  // Nearest living, visible player-side creature: preselected as the monster's target (its turn
  // starting, or the card opening with no target / a downed one). The DM can still pick another.
  const myTurnNow = !!initiative?.running && initiative.entries.find((e) => e.isActive)?.tokenId === token.id;
  useEffect(() => {
    if (!sb) return;
    const cur = tokens.find((t) => t.id === sbTargetId);
    if (cur && !(typeof cur.currentHp === 'number' && cur.currentHp <= 0)) return;
    const foes = tokens.filter(
      (t) =>
        t.id !== token.id &&
        !t.hidden &&
        !t.godsBaneBlade &&
        isPartySide(t, sheets) !== isPartySide(token, sheets) &&
        !(typeof t.currentHp === 'number' && t.currentHp <= 0),
    );
    if (!foes.length) return;
    const near = foes.reduce((a, b) => (gridFeet(token, b) < gridFeet(token, a) ? b : a));
    setSbTargetId(near.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token.id, myTurnNow, !!sb]);
  const sbTargetName = tokens.find((t) => t.id === sbTargetId)?.label ?? '';

  const canControl = isDm || token.controllerId === meId;
  // Enemy numbers are stripped server-side for players (see `tokenForPlayers`); don't show empty editable boxes.
  const statsHidden = !isDm && statsHiddenFromPlayers(token);
  const statblockHidden = !isDm && statblockHiddenFromPlayers(token);
  const isActiveTurn =
    !!initiative?.running &&
    initiative.entries.find((e) => e.isActive)?.tokenId === token.id;
  const speed = tokenWalkSpeed(token, sheets);
  const moveBudget = speed + (token.extraMove ?? 0);
  const moveUsed = token.turnAnchor
    ? gridFeet(token.turnAnchor, { x: token.x, y: token.y })
    : 0;

  const linkedEntry = token.statblock?.fromId
    ? (bestiary.find((s) => s.id === token.statblock!.fromId) ?? null)
    : null;

  const beginAoe = useStore((s) => s.beginAoe);

  /**
   * Monster action economy (same tracker as a character's): an attack row is one swing of the Action —
   * as many swings as its Multiattack allows (1 without one); Multiattack, a save / area / damage action
   * or a spell spends the whole Action (or the Bonus Action / Reaction it is). Spending past the limit
   * asks first, so the DM can still overrule. Legendary / lair actions have their own counters.
   */
  const spendEconomy = useStore((s) => s.spendEconomy);
  const multiTotal = (() => {
    const m = sb?.actions.find((x) => /^multiattack/i.test(x.name));
    return m ? parseMultiattack(m.description, sb!.actions).reduce((n, st) => n + st.count, 0) : 0;
  })();
  function spendFor(a: { actionType?: SheetAction['actionType']; attackBonus?: number }, whole = false): boolean {
    if (a.actionType === 'legendary' || a.actionType === 'lair') return true;
    const k = economyKindOf(a.actionType);
    if (!k) return true;
    const swing = !whole && typeof a.attackBonus === 'number' && k !== 'reaction';
    return spendEconomy(token.id, k, swing ? { attack: true, maxAttacks: k === 'action' ? Math.max(1, multiTotal) : 1 } : undefined);
  }

  /** Limited-use action (Recharge / N per Day): count the use; ask before re-using a spent one. */
  function useLimited(a: NonNullable<Token['statblock']>['actions'][number]): boolean {
    const lim = actionLimit(a);
    if (!lim) return true;
    const used = token.actionUses?.[a.id] ?? 0;
    if (!actionAvailable(lim, used)) {
      const why = lim.kind === 'recharge' ? `chưa recharge (cần ${lim.min}–6)` : `đã dùng hết ${lim.max}/ngày`;
      if (!window.confirm(`${a.name}: ${why}. Vẫn dùng?`)) return false;
    }
    send({ t: 'updateToken', id: token.id, patch: { actionUses: { ...(token.actionUses ?? {}), [a.id]: used + 1 } } });
    return true;
  }
  /** The effect a failed save leaves (condition + repeat save), read from the action text. */
  function saveEffect(a: NonNullable<Token['statblock']>['actions'][number]) {
    const condition = failCondition(a.description);
    if (!condition || !a.save) return undefined;
    const repeat = /end of each of its turns|end of each of the target's turns|repeat(?:s)? the save at the end/i.test(a.description ?? '')
      ? ('end-of-turn' as const)
      : /start of each of its turns/i.test(a.description ?? '')
        ? ('start-of-turn' as const)
        : undefined;
    return {
      id: '',
      name: a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim(),
      sourceTokenId: token.id,
      condition,
      note: 'Từ action của quái; thời hạn xem mô tả',
      save: repeat ? { ability: a.save.ability, dc: a.save.dc, repeat } : undefined,
    };
  }
  async function runMultiattack(steps: ReturnType<typeof parseMultiattack>, targetId: string, targetName: string) {
    for (const st of steps) {
      const act = sb!.actions.find((x) => x.id === st.actionId);
      if (!act || typeof act.attackBonus !== 'number') continue;
      const parts = statblockDamageParts(act, sb!);
      for (let i = 0; i < st.count; i++) {
        await attackRoll({
          label: `${sb!.name} · ${act.name}${st.count > 1 ? ` (${i + 1}/${st.count})` : ''} → ${targetName} (Multiattack)`,
          attackBonus: act.attackBonus,
          rollMode: sbRollMode,
          damageParts: parts,
          targetTokenId: targetId,
          attackerTokenId: token.id,
          attackRange: attackRangeOf(act),
          attackKind: attackKindOf(act),
          rangeText: act.range ?? act.description,
          actionName: act.name,
        });
      }
    }
  }

  /** One stat-block action against one target (an attack roll, its save, or plain damage) — no economy spend. */
  async function runOne(act: SheetAction, targetId: string, tag: string) {
    const tName = tokens.find((t) => t.id === targetId)?.label ?? '';
    const parts = statblockDamageParts(act, sb!);
    const label = `${sb!.name} · ${act.name} → ${tName}${tag}`;
    if (typeof act.attackBonus === 'number') {
      await attackRoll({
        label,
        attackBonus: act.attackBonus,
        rollMode: sbRollMode,
        damageParts: parts,
        targetTokenId: targetId,
        attackerTokenId: token.id,
        attackRange: attackRangeOf(act),
        attackKind: attackKindOf(act),
        rangeText: act.range ?? act.description,
        actionName: act.name,
      });
    } else if (act.save) {
      send({
        t: 'spellSave',
        targetTokenId: targetId,
        ability: act.save.ability,
        dc: act.save.dc,
        label,
        damageOnFail: saveFailParts(act, parts),
        damageHalfOnSave: halfOnSave(act.description ?? ''),
        sourceTokenId: token.id,
        actionName: act.name,
        effectOnFail: saveEffect(act),
      });
    } else if (parts.length) {
      await damageRoll(label, parts, targetId, { tokenId: token.id });
    }
  }
  function openPlan(a: SheetAction) {
    const steps = parseMultiattack(a.description, sb!.actions);
    const rows = steps.flatMap((st) => Array.from({ length: st.count }, () => ({ actionId: st.actionId, targetId: sbTargetId })));
    setPlan(plan?.actionId === a.id ? null : { actionId: a.id, rows });
  }
  async function runPlan(a: SheetAction) {
    if (!plan || !spendFor(a, true)) return;
    const rows = plan.rows.filter((r) => r.targetId);
    setPlan(null);
    for (let i = 0; i < rows.length; i++) {
      const act = sb!.actions.find((x) => x.id === rows[i].actionId);
      if (act) await runOne(act, rows[i].targetId, ` (Multiattack ${i + 1}/${rows.length})`);
    }
  }
  async function runMultiTarget(a: SheetAction, attack: SheetAction) {
    if (!multiPick || !spendFor(a, true) || !useLimited(a)) return;
    const ids = multiPick.ids;
    setMultiPick(null);
    for (const id of ids) await runOne(attack, id, ` (${a.name})`);
  }
  /** Use one spell from a Spellcasting list: counts its per-day use / its level's slot. */
  function useSpellEntry(e: MonsterSpellEntry): boolean {
    const key = e.slotLevel ? `slot:${e.slotLevel}` : e.perDay ? `spell:${e.name.toLowerCase()}` : '';
    if (!key) return true;
    const max = e.slotLevel ? (e.slots ?? 0) : (e.perDay ?? 0);
    const used = token.actionUses?.[key] ?? 0;
    if (used >= max && !window.confirm(`${e.name}: đã dùng hết ${max}${e.slotLevel ? ` slot cấp ${e.slotLevel}` : '/ngày'}. Vẫn dùng?`)) return false;
    send({ t: 'updateToken', id: token.id, patch: { actionUses: { ...(token.actionUses ?? {}), [key]: used + 1 } } });
    return true;
  }
  // Spell lists written in Spellcasting traits / actions ("At Will: …, 1/Day Each: …", "1st level (4 slots): …")
  const spellBlocks = (sb && !linkedSheet ? [...sb.traits, ...sb.actions] : [])
    .filter((x) => /^(?:innate )?spellcasting/i.test(x.name))
    .map((x) => ({ from: x, parsed: parseSpellList(x.description, (n) => !!findCantrip(n)) }))
    .filter((b) => b.parsed.entries.length > 0);
  const spellActionIds = new Set(spellBlocks.map((b) => (b.from as { id?: string }).id).filter(Boolean));
  const bestiaryNames = bestiary.map((s) => s.name);

  function startActionAoe(
    a: NonNullable<Token['statblock']>['actions'][number],
    base: string,
    parts: ReturnType<typeof statblockDamageParts>,
  ) {
    const desc = a.description ?? '';
    const spec = parseArea(desc);
    if (!spec || !a.save) return;
    const point = /point (?:you|it) choose|point within|within \d+ feet of (?:you|it)/i.test(desc);
    const rangeFeet = Number(/within (\d+) feet/i.exec(desc)?.[1] ?? 0);
    const half = halfOnSave(desc);
    const save = a.save;
    if (!spendFor(a, true) || !useLimited(a)) return;
    const effectOnFail = saveEffect(a);
    beginAoe({
      label: base,
      spec,
      anchor:
        point && (spec.shape === 'sphere' || spec.shape === 'cube')
          ? 'point'
          : defaultAnchor(spec, 0, true),
      casterTokenId: token.id,
      rangeFeet: point ? rangeFeet : 0,
      onConfirm: (ids, aoeId) =>
        ids.forEach((id) =>
          send({
            t: 'spellSave',
            targetTokenId: id,
            ability: save.ability,
            dc: save.dc,
            label: base,
            damageOnFail: saveFailParts(a, parts),
            damageHalfOnSave: half,
            aoeId,
            sourceTokenId: token.id,
            actionName: a.name,
            effectOnFail,
          }),
        ),
    });
  }

  function saveToBestiary() {
    const next = statblockFromToken(token, linkedEntry ?? undefined);
    send({ t: 'bestiaryUpsert', statblock: next });
    if (!linkedEntry) send({ t: 'updateToken', id: token.id, patch: { statblock: tokenStatblockFrom(next) } });
    openBestiary(next.id);
  }

  function patch(p: Partial<Token>) {
    send({ t: 'updateToken', id: token.id, patch: p });
  }

  const coverVi: Record<string, string> = { half: 'che ½', threequarters: 'che ¾', total: 'che hoàn toàn' };
  const statusBits = [
    token.cover && token.cover !== 'none' ? coverVi[token.cover] : '',
    token.exhaustion ? `kiệt sức ${token.exhaustion}` : '',
    (token.effects?.length ?? 0) > 0 ? `${token.effects!.length} hiệu ứng` : '',
    token.concentration ? 'đang tập trung' : '',
  ].filter(Boolean);
  const headMeta =
    sb?.meta ?? (linkedSheet ? [linkedSheet.species, linkedSheet.className && classLine(linkedSheet)].filter(Boolean).join(' · ') : '');
  const showPcBlock = !sb && !!linkedSheet && (isDm || linkedSheet.ownerId === meId);

  return (
    <div ref={rootRef} className={`inspector sbx ${canSeeStatblock || showPcBlock ? 'with-sb' : ''}${dock === 'bottom' ? ' dock-bottom' : ''}`}>
      <div className="sbx-head">
        <span className="sbx-crest" aria-hidden />
        <div className="sbx-head-row">
        <input className="sbx-name" value={token.label} onChange={(e) => patch({ label: e.target.value })} />
        {dockRoomy && (
          <button
            className="link sbx-tab"
            title={dock === 'bottom' ? 'Chuyển bảng này sang cột bên phải' : 'Chuyển bảng này xuống dải dưới bản đồ (chia cột ngang, đỡ chiếm bề ngang)'}
            onClick={() => setInspectorDock(dock === 'bottom' ? 'right' : 'bottom')}
          >
            {dock === 'bottom' ? '⇥' : '⤓'}
          </button>
        )}
        <button
          className={`link sbx-tab ${panel === 'status' ? 'on' : ''}`}
          title={`Trạng thái${statusBits.length ? `: ${statusBits.join(', ')}` : ''} (che chắn, kiệt sức, hiệu ứng${isDm ? ", madness, God's Bane" : ''})`}
          onClick={() => togglePanel('status')}
        >
          ⚔{statusBits.length > 0 && <sup>{statusBits.length}</sup>}
        </button>
        <button
          className={`link sbx-tab ${panel === 'setup' ? 'on' : ''}`}
          title="Thiết lập token: ảnh, cỡ, màu, ẩn / hiện, bestiary, phòng thủ"
          onClick={() => togglePanel('setup')}
        >
          ⚙
        </button>
        <button
          className="link"
          title="Nhân bản token (bản sao độc lập)"
          onClick={() => send({ t: 'copyToken', id: token.id, x: token.x + 1, y: token.y })}
        >
          ⧉
        </button>
        {canControl && (
          <button
            className="link danger"
            title="Xóa token (phím Delete)"
            onClick={() => {
              if (!window.confirm(`Xóa token "${token.label}"?`)) return;
              send({ t: 'removeToken', id: token.id });
              onClose();
            }}
          >
            🗑
          </button>
        )}
        <button className="link" onClick={onClose}>
          ✕
        </button>
        </div>
        {headMeta && <div className="sbx-meta">{headMeta}</div>}
      </div>
      {isDm && (token.statblock?.artUrl ?? linkedEntry?.artUrl) && (
        <a className="sb-art" href={token.statblock?.artUrl ?? linkedEntry?.artUrl} target="_blank" rel="noreferrer" title="Bấm để xem ảnh lớn">
          <img src={token.statblock?.artUrl ?? linkedEntry?.artUrl} alt="" loading="lazy" />
        </a>
      )}
      {statsHidden && token.healthTier && (
        <p className="hint insp-tier">
          {HEALTH_TIER_VI[token.healthTier].icon} Tình trạng: <strong>{HEALTH_TIER_VI[token.healthTier].text}</strong>
          <span> — AC / HP của kẻ địch được giấu</span>
        </p>
      )}
      {!statsHidden && (
        <div className="sbx-core">
          <StatDiamond
            label="AC"
            title={typeof token.armorClass === 'number' && coverAcBonus(token.cover) > 0 ? `Hiệu lực ${token.armorClass + coverAcBonus(token.cover)} nhờ che chắn (tự cộng khi bị đánh)` : 'Armor Class'}
          >
            <input
              type="number"
              aria-label="AC"
              value={token.armorClass ?? ''}
              onChange={(e) => patch({ armorClass: e.target.value === '' ? undefined : Number(e.target.value) })}
            />
            {typeof token.armorClass === 'number' && coverAcBonus(token.cover) > 0 && (
              <small className="sbx-eff">{token.armorClass + coverAcBonus(token.cover)}</small>
            )}
          </StatDiamond>
          <StatDiamond label="HP" width={110} title="Hit Points hiện tại / tối đa">
            <input
              type="number"
              aria-label="HP"
              className="sbx-hp"
              value={token.currentHp ?? ''}
              onChange={(e) => patch({ currentHp: e.target.value === '' ? undefined : Number(e.target.value) })}
            />
            <span className="sbx-slash">/</span>
            <input
              type="number"
              aria-label="HP tối đa"
              className="sbx-hp max"
              value={token.maxHp ?? ''}
              onChange={(e) => patch({ maxHp: e.target.value === '' ? undefined : Number(e.target.value) })}
            />
          </StatDiamond>
          <StatDiamond label="Tốc độ" width={110} unit="ft" title={isActiveTurn ? 'Đã đi / được đi trong lượt này' : 'Tốc độ đi bộ'}>
            {isActiveTurn ? `${moveUsed}/${moveBudget}` : speed}
          </StatDiamond>
        </div>
      )}
      {canControl && isActiveTurn && (
        <div className={`sbx-move ${moveUsed > moveBudget ? 'over' : ''}`}>
          {moveBlockedBy(token) ? (
            <span>{moveBlockedBy(token)!.toLowerCase()} (tốc độ 0)</span>
          ) : tokenConditions(token).includes('prone') ? (
            <span>ngã (tốc độ ½: bò, hoặc đứng dậy tốn ½)</span>
          ) : null}
          <button className="link" onClick={() => tokenDash(token.id)} title="Dùng action Dash">
            ⚡ Dash
          </button>
          <button className="link" onClick={() => resetTokenMove(token.id)} title="Trả token về vị trí đầu lượt">
            ↺ Reset
          </button>
        </div>
      )}
      {!statblockHidden && <DefenseLine defenses={token.defenses ?? sb?.defenses} />}
      {panel !== 'status' && <EffectChips token={token} onOpen={() => togglePanel('status')} />}
      {token.cover === 'total' && (
        <p className="hint cover-total-note">
          ⚠ Mục tiêu đang <strong>che hoàn toàn</strong>: không thể bị nhắm bởi đòn tầm xa.
        </p>
      )}

      {panel === 'status' && (
        <div className="sbx-panel">
          <div className="sbx-panel-title">⚔ Trạng thái</div>
          <TokenSightFields token={token} sheet={linkedSheet ?? undefined} canEdit={canControl} />
          <div className="insp-grid">
            {isDm && !statsHidden && (
              <label className="chk madness-save">
                <button
                  className="roll-btn sm"
                  title="Bắt save madness (WIS + INT mod); trượt thì choáng và tung bảng madness lên sheet"
                  onClick={() => {
                    const dc = Number(window.prompt('Madness: DC save WIS?', '13'));
                    if (!dc) return;
                    const t = window.prompt('Cấp madness: 1 = ngắn hạn, 2 = dài hạn, 3 = vĩnh viễn', '1');
                    const tier = t === '3' ? 'indefinite' : t === '2' ? 'long' : 'short';
                    send({ t: 'madnessSave', targetTokenIds: [token.id], dc, tier, label: 'Madness' });
                  }}
                >
                  🌀 Save madness
                </button>
              </label>
            )}
            {/* PCs keep Exhaustion on their sheet; a monster/NPC token keeps its own */}
            {!statsHidden && !sheets.some((s) => s.tokenId === token.id) && (
              <label className="chk">
                <ExhaustionStepper value={token.exhaustion} onChange={(v) => patch({ exhaustion: v })} />
              </label>
            )}
            <label>
              Che chắn (cover)
              <select value={token.cover ?? 'none'} onChange={(e) => patch({ cover: e.target.value as CoverLevel })}>
                <option value="none">Không che</option>
                <option value="half">Nửa che (+2 AC)</option>
                <option value="threequarters">3/4 che (+5 AC)</option>
                <option value="total">Che hoàn toàn</option>
              </select>
            </label>
            {isDm && token.statblock && !linkedSheet && (
              <label
                className="chk"
                title="Brutal strike: 1 đòn mất hơn ½ HP tối đa → quái thường tung death save (DC 10 hoặc ½ sát thương, lấy cao hơn), trượt là chết. Boss miễn. Mặc định quái có legendary action hoặc ngoại thần (God's Bane) là boss."
              >
                <input
                  type="checkbox"
                  checked={isBossToken(token)}
                  onChange={(e) => patch({ boss: e.target.checked })}
                />
                👑 Boss {brutalStrikeEligible(token, false) ? '' : '(miễn brutal strike)'}
              </label>
            )}
          </div>
          {isDm && <GodsBaneTokenBox token={token} />}
          <EffectsPanel token={token} />
        </div>
      )}

      {/* Token set-up (look, visibility, bestiary sync, defenses): opened from the header's ⚙ */}
      {panel === 'setup' && (
      <div className="sbx-panel">
        <div className="sbx-panel-title">⚙ Thiết lập token</div>
          {isDm && linkedEntry && (
          <div className="loot-roller">
            <button
              className="roll-btn"
              title="Roll nhanh tiền rơi ra theo CR — homebrew, không phải bảng DMG, chỉ để đỡ tự set tay. Vật phẩm ma thuật vẫn do DM tự thêm."
              onClick={() => setRolledLoot(randomLootFor(linkedEntry.cr))}
            >
              🎲 random loot (CR {linkedEntry.cr})
            </button>
            {rolledLoot && (
              <div className="loot-result">
                <span>
                  {COIN_TYPES.filter((c) => rolledLoot[c] > 0)
                    .map((c) => `${rolledLoot[c]} ${c}`)
                    .join(' · ') || '0'}
                  {' '}(≈ {currencyInGp(rolledLoot).toFixed(2)} gp)
                </span>
                <select value={lootTargetSheetId} onChange={(e) => setLootTargetSheetId(e.target.value)}>
                  <option value="">— cộng vào nhân vật —</option>
                  {sheets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button
                  className="roll-btn strong"
                  disabled={!lootTargetSheetId}
                  onClick={() => {
                    const target = sheets.find((s) => s.id === lootTargetSheetId);
                    if (!target) return;
                    send({
                      t: 'upsertSheet',
                      sheet: { ...target, currency: addCurrency(target.currency, rolledLoot) },
                      base: target,
                    });
                    setRolledLoot(null);
                    setLootTargetSheetId('');
                  }}
                >
                  + cộng
                </button>
                <button className="link" onClick={() => setRolledLoot(null)}>
                  ✕
                </button>
              </div>
            )}
          </div>
        )}
      {!token.statblock && mySheets.length > 0 && (
        <p className="hint insp-link">🔗 Đổi tên, đổi ảnh, gán nhân vật: chuột phải vào token (màn hình cảm ứng: giữ tay hoặc chạm 2 lần).</p>
      )}
      {isDm && token.statblock && !linkedSheet && (
        <label className="chk insp-autoreact" title="Bật: Parry / né bằng save / giảm sát thương tự dùng khi có lợi. Tắt: DM tự bấm.">
          <input type="checkbox" checked={token.autoReactions !== false} onChange={(e) => patch({ autoReactions: e.target.checked ? undefined : false })} />
          Tự dùng reaction phòng thủ
        </label>
      )}
      {isDm && (
        <div className="insp-sb-link">
          {linkedEntry && (
            <button title="Mở stat block gốc trong Bestiary" onClick={() => openBestiary(linkedEntry.id)}>
              📖 Mở statblock
            </button>
          )}
          {linkedEntry && (
            <button
              title="Nạp lại statblock từ Bestiary vào token này (ghi đè chỉnh sửa riêng trên token, nếu có) — dùng khi Bestiary vừa được cập nhật (vd thêm DC/mod phép) sau khi token đã spawn"
              onClick={() => patch({ statblock: tokenStatblockFrom(linkedEntry) })}
            >
              🔄 Đồng bộ từ Bestiary
            </button>
          )}
          <button
            title={
              linkedEntry
                ? 'Ghi chỉnh sửa của token này ngược lại vào stat block gốc'
                : 'Tạo stat block mới trong Bestiary từ token này'
            }
            onClick={saveToBestiary}
          >
            {linkedEntry ? '💾 Cập nhật statblock' : '💾 Lưu vào Bestiary'}
          </button>
        </div>
      )}
      {isDm && (
        <label className="chk insp-group">
          <input type="checkbox" checked={inGroup} onChange={onToggleGroup} />
          Thêm vào nhóm tung initiative
        </label>
      )}
      {token.statblock && (
        <p className="hint insp-npc-note">
          Token NPC (có stat block) — không gán được vào character sheet. Nhân bản (⧉) nếu cần
          token giống nhau.
        </p>
      )}
        <div className="insp-grid">
        <label>
          Cỡ
          <select
            value={token.size}
            onChange={(e) => patch({ size: e.target.value as TokenSize })}
          >
            {['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Màu
          <input
            type="color"
            value={token.color}
            onChange={(e) => patch({ color: e.target.value })}
          />
        </label>
        <ImageField
          label="Ảnh token"
          token={token.statblock ? 'crimson' : 'gold'}
          value={token.imageUrl}
          onChange={(url) => patch({ imageUrl: url ?? '' })}
        />
        {isDm && (
          <label className="chk">
            <input
              type="checkbox"
              checked={token.hidden}
              onChange={(e) => patch({ hidden: e.target.checked })}
            />
            Ẩn với người chơi
          </label>
        )}
        {isDm && token.statblock && (
          <label className="chk" title="Mặc định người chơi KHÔNG thấy AC / HP / statblock của quái — chỉ thấy tình trạng (nguyên vẹn → gục ngã). Bật để lộ hết.">
            <input
              type="checkbox"
              checked={!!token.revealStats}
              onChange={(e) => patch({ revealStats: e.target.checked || undefined })}
            />
            Hiện AC / HP cho người chơi
          </label>
        )}
        </div>
      {isDm && !statblockHidden && (
        <details className="def-details">
          <summary>Phòng thủ (kháng / miễn / DR)</summary>
          <DefensesEditor
            defenses={token.defenses}
            onChange={(d) => patch({ defenses: d })}
          />
        </details>
      )}
      </div>
      )}

      {showPcBlock && linkedSheet && <PcStatblock sheet={linkedSheet} />}
      {canSeeStatblock && sb && (
        <div className="sb-inspect">
          <RollModeToggle mode={sbRollMode} onChange={setSbRollMode} />

          <div className="sb-ability-roll">
            {ABILITIES.map((ab) => {
              const mod = abilityMod(sb.abilities[ab]);
              const save = tokenSaveBonus(sb, ab);
              return (
                <div key={ab} className="sb-abr">
                  <button
                    className="roll-btn sm"
                    title={`${sb.name} — ${ab.toUpperCase()} check`}
                    onClick={() =>
                      rollDice(`${sb.name} · ${ab.toUpperCase()} check${mtag}${etag('check')}`, sbd20(mod))
                    }
                  >
                    {ab.toUpperCase()} {fmtMod(mod)}
                  </button>
                  <button
                    className={`roll-btn sm ${sb.saveProficiencies.includes(ab) ? 'prof' : ''}`}
                    title={`${sb.name} — ${ab.toUpperCase()} save`}
                    onClick={() =>
                      rollDice(`${sb.name} · ${ab.toUpperCase()} save${mtag}${etag('save')}`, sbd20(save, 'save'))
                    }
                  >
                    save {fmtMod(save)}
                  </button>
                </div>
              );
            })}
          </div>

          {(sb.skills ?? []).length > 0 && (
            <div className="sb-skill-roll">
              {(sb.skills ?? []).map((sk) => (
                <button
                  key={sk.skill}
                  className="roll-btn sm"
                  onClick={() => {
                    const subj = moonSubjectOf(token, moonRoom);
                    const mm = moonCheckMode(moonRoom?.moon?.key, sk.skill, subj);
                    const mb = moonCheckBonus(moonRoom?.moon?.key, sk.skill, subj);
                    const tag = [mm?.why, mb?.why].filter(Boolean).join(', ');
                    const n = mm ? d20Check(sk.bonus + (mb?.amount ?? 0) + exhaustionPenalty(token.exhaustion), combineRollModes(sbMode('check'), mm.mode)) : sbd20(sk.bonus + (mb?.amount ?? 0));
                    rollDice(`${sb.name} · ${sk.skill}${mtag}${etag('check')}${tag ? ` [${tag}]` : ''}`, n);
                  }}
                >
                  {sk.skill} {fmtMod(sk.bonus)}
                </button>
              ))}
            </div>
          )}

          <div className="sb-quick-roll">
            <button
              className="roll-btn sm"
              onClick={() =>
                rollDice(
                  `${sb.name} · Initiative${mtag}${etag('check')}${initWhy.length ? ` [lợi thế: ${initWhy.join(', ')}]` : ''}`,
                  d20Check(sb.initiativeMod + exhaustionPenalty(token.exhaustion), initMode()),
                )
              }
            >
              Init {fmtMod(sb.initiativeMod)}
            </button>
          </div>

          {(isDm || envLight.rules.length > 0) && (
            <div className="sb-env">
              {isDm && (
                <label title="Ánh sáng tại chỗ token này đứng (bỏ trống = theo cảnh)">
                  {hereLight ? LIGHT_ICON[hereLight] : '💡'}
                  <select
                    value={token.light ?? ''}
                    onChange={(e) => send({ t: 'setLight', tokenId: token.id, light: (e.target.value || null) as SceneLight | null })}
                  >
                    <option value="">Theo cảnh{hereLight && !token.light ? ` (${SCENE_LIGHT_VI[hereLight]})` : ''}</option>
                    {SCENE_LIGHTS.map((l) => (
                      <option key={l} value={l}>
                        {LIGHT_ICON[l]} {SCENE_LIGHT_VI[l]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {envLight.rules.map((m) => (
                <span key={m.from} className="sb-env-rule" title={m.from}>
                  ⚙ {m.from}:{' '}
                  {[
                    m.startDamage && `đầu lượt ${m.startDamage.dice} ${m.startDamage.type}`,
                    m.disadvantage?.length && `bất lợi ${m.disadvantage.map((k) => (k === 'attack' ? 'đánh' : k === 'check' ? 'kiểm tra' : 'cứu')).join('/')}`,
                    m.conditions?.length && m.conditions.join(', '),
                    m.note,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              ))}
            </div>
          )}
          <label className="sb-target">
            {sb.name} tấn công →
            <select value={sbTargetId} onChange={(e) => setSbTargetId(e.target.value)}>
              <option value="">— mục tiêu —</option>
              {tokens
                .filter((t) => t.id !== token.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
            </select>
          </label>
          {[...sb.actions, ...moonActs].map((a) => {
            const parts = statblockDamageParts(a, sb);
            const isAttack = typeof a.attackBonus === 'number' && parts.length > 0;
            const base = `${sb.name} · ${a.name}`;
            const combined = parts.map((p) => p.dice).join(' + ');
            const lim = actionLimit(a);
            const used = token.actionUses?.[a.id] ?? 0;
            const spent = !actionAvailable(lim, used);
            const multi = /^multiattack/i.test(a.name) ? parseMultiattack(a.description, sb.actions) : [];
            const opts = multi.length ? multiattackOptions(a.description, sb.actions) : { swaps: [], pre: [] };
            const mt = multiTargetSpec(a, sb.actions);
            const sm = isDm ? summonSpec(a, bestiaryNames) : null;
            if (spellActionIds.has(a.id)) {
              return (
                <div key={a.id} className="sb-act">
                  <span className="sb-act-name" title={a.description}>{a.name}</span>
                  <span className="sb-act-detail">danh sách phép ở mục 🔮 bên dưới</span>
                </div>
              );
            }
            const dmgLabel = parts
              .map((p) => `${p.dice}${p.type ? ' ' + p.type : ''}`)
              .join(' + ');
            return (
              <div key={a.id} className="sb-act">
                <span className="sb-act-name" title={a.description}>
                  {autoFeatures.has(a.name.toLowerCase()) && <span className="mech-badge" title="App tự áp dụng phần đặc biệt của hành động này (ghì, hút máu, chí mạng…)">⚙ </span>}
                  {a.name}
                  {lim && (
                    <span className={`sb-limit ${spent ? 'spent' : ''}`}>
                      {lim.kind === 'recharge'
                        ? spent ? ' · đã dùng (tự tung recharge đầu lượt)' : ' · sẵn sàng'
                        : ` · còn ${Math.max(0, lim.max - used)}/${lim.max}`}
                    </span>
                  )}
                  {lim && used > 0 && (
                    <button
                      className="link"
                      title="Đặt lại: dùng được ngay"
                      onClick={() => {
                        const next = { ...(token.actionUses ?? {}) };
                        delete next[a.id];
                        send({ t: 'updateToken', id: token.id, patch: { actionUses: next } });
                      }}
                    >
                      ↺
                    </button>
                  )}
                </span>
                <span className="sb-act-detail">
                  {isAttack ? `${fmtMod(a.attackBonus!)} · ${dmgLabel}` : a.notation || a.description || ''}
                </span>
                {multi.length > 0 && sbTargetId && (
                  <button
                    className="roll-btn strong"
                    title={`Tung lần lượt: ${multi.map((m) => `${m.count}× ${m.name}`).join(', ')}`}
                    onClick={() => spendFor(a, true) && void runMultiattack(multi, sbTargetId, sbTargetName)}
                  >
                    ⚔ {multi.map((m) => `${m.count}×${m.name}`).join(' + ')}
                  </button>
                )}
                {multi.length > 0 && (
                  <button
                    className="roll-btn"
                    title={`Chia từng đòn: chọn đòn (kể cả đòn thay thế${opts.swaps.length ? ': ' + opts.swaps.map((x) => x.name).join(', ') : ''}) và mục tiêu cho mỗi lượt`}
                    onClick={() => openPlan(a)}
                  >
                    📝 chia đòn
                  </button>
                )}
                {mt && (
                  <button
                    className="roll-btn strong"
                    title={`${mt.attack.name} vào tối đa ${mt.max} mục tiêu khác nhau`}
                    onClick={() => setMultiPick(multiPick?.actionId === a.id ? null : { actionId: a.id, ids: sbTargetId ? [sbTargetId] : [] })}
                  >
                    ⚔ ≤{mt.max} mục tiêu
                  </button>
                )}
                {sm && (
                  <button
                    className="roll-btn strong"
                    title={`Đặt ${sm.count} ${sm.name} quanh ${token.label}; đang combat thì chung initiative, đi ngay sau`}
                    onClick={() => {
                      const target = bestiary.find((s) => s.name === sm.name);
                      if (!target || !spendFor(a, true) || !useLimited(a)) return;
                      send({ t: 'summon', tokenId: token.id, statblockId: target.id, count: sm.count, label: a.name });
                    }}
                  >
                    ✨ {sm.count}× {sm.name}
                  </button>
                )}
                {plan?.actionId === a.id && (
                  <div className="sb-plan">
                    {opts.pre.length > 0 && (
                      <p className="hint">Trước đó: {opts.pre.map((x) => x.name).join(', ')} (bấm ở dòng của nó)</p>
                    )}
                    {plan.rows.map((r, i) => {
                      const choices = [...new Set([...multi.map((m) => m.actionId), ...opts.swaps.map((x) => x.id)])];
                      return (
                        <div key={i} className="sb-plan-row">
                          <span>{i + 1}.</span>
                          <select
                            value={r.actionId}
                            onChange={(e) => setPlan({ ...plan, rows: plan.rows.map((x, j) => (j === i ? { ...x, actionId: e.target.value } : x)) })}
                          >
                            {choices.map((id) => (
                              <option key={id} value={id}>
                                {sb.actions.find((x) => x.id === id)?.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={r.targetId}
                            onChange={(e) => setPlan({ ...plan, rows: plan.rows.map((x, j) => (j === i ? { ...x, targetId: e.target.value } : x)) })}
                          >
                            <option value="">— bỏ —</option>
                            {tokens
                              .filter((t) => t.id !== token.id)
                              .map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.label} ({gridFeet(token, t)} ft)
                                </option>
                              ))}
                          </select>
                        </div>
                      );
                    })}
                    <button className="roll-btn strong" disabled={!plan.rows.some((r) => r.targetId)} onClick={() => void runPlan(a)}>
                      ⚔ Tung {plan.rows.filter((r) => r.targetId).length} đòn
                    </button>
                  </div>
                )}
                {mt && multiPick?.actionId === a.id && (
                  <div className="sb-plan">
                    {tokens
                      .filter((t) => t.id !== token.id && !t.godsBaneBlade)
                      .sort((x, y) => gridFeet(token, x) - gridFeet(token, y))
                      .map((t) => {
                        const on = multiPick.ids.includes(t.id);
                        return (
                          <label key={t.id} className="sb-plan-row">
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={!on && multiPick.ids.length >= mt.max}
                              onChange={() =>
                                setMultiPick({ ...multiPick, ids: on ? multiPick.ids.filter((x) => x !== t.id) : [...multiPick.ids, t.id] })
                              }
                            />
                            {t.label} <em>({gridFeet(token, t)} ft)</em>
                          </label>
                        );
                      })}
                    <button className="roll-btn strong" disabled={!multiPick.ids.length} onClick={() => void runMultiTarget(a, mt.attack)}>
                      ⚔ {mt.attack.name} × {multiPick.ids.length}
                    </button>
                  </div>
                )}
                {isAttack && sbTargetId && (
                  <button
                    className="roll-btn strong"
                    onClick={() =>
                      spendFor(a) &&
                      useLimited(a) &&
                      attackRoll({
                        label: `${base} → ${sbTargetName}${mtag}`,
                        attackBonus: a.attackBonus!,
                        rollMode: sbRollMode,
                        damageParts: parts,
                        targetTokenId: sbTargetId,
                        attackerTokenId: token.id,
                        attackRange: attackRangeOf(a),
                        attackKind: attackKindOf(a),
                        rangeText: a.range ?? a.description,
                        actionName: a.name,
                      })
                    }
                  >
                    ⚔
                  </button>
                )}
                {isAttack && !sbTargetId && (
                  <button
                    className="roll-btn"
                    onClick={() => spendFor(a) && rollDice(`${base} (đánh)${mtag}${etag('attack')}`, sbd20(a.attackBonus!, 'attack'))}
                  >
                    đánh
                  </button>
                )}
                {a.save && parseArea(a.description) && (
                  <button
                    className="roll-btn strong"
                    title="Đặt vùng AoE lên bản đồ, chọn mục tiêu rồi tự roll save"
                    onClick={() => startActionAoe(a, base, parts)}
                  >
                    🔺 vùng
                  </button>
                )}
                {a.save && !parseArea(a.description) && (
                  <button
                    className="roll-btn strong"
                    disabled={!sbTargetId}
                    title={
                      sbTargetId
                        ? 'Roll saving throw cho mục tiêu đã chọn, tự roll sát thương nếu fail'
                        : 'Chọn mục tiêu ở trên trước'
                    }
                    onClick={() =>
                      sbTargetId &&
                      // a rider save after an attack already counted the use on the ⚔ click
                      (isAttack || (spendFor(a, true) && useLimited(a))) &&
                      send({
                        t: 'spellSave',
                        targetTokenId: sbTargetId,
                        ability: a.save!.ability,
                        dc: a.save!.dc,
                        label: `${base} → ${sbTargetName}`,
                        damageOnFail: saveFailParts(a, parts),
                        damageHalfOnSave: halfOnSave(a.description ?? ''),
                        sourceTokenId: token.id,
                        actionName: a.name,
                        effectOnFail: saveEffect(a),
                      })
                    }
                  >
                    🎯 save
                  </button>
                )}
                {parts.length > 0 && !a.save && (
                  <button
                    className="roll-btn"
                    onClick={() =>
                      spendFor(a, true) &&
                      useLimited(a) &&
                      (sbTargetId
                        ? damageRoll(`${base} → ${sbTargetName}`, parts, sbTargetId, {
                            tokenId: token.id,
                          })
                        : rollDice(`${base} (dmg)`, combined))
                    }
                  >
                    dmg
                  </button>
                )}
                {a.notation && !a.damage && (
                  <button className="roll-btn" onClick={() => rollDice(base, a.notation!)}>
                    tung
                  </button>
                )}
              </div>
            );
          })}
          {isDm && !linkedSheet && (() => {
            const mechs = monsterMechanics(sb);
            const stances = mechanicsOfKind(mechs, 'stance');
            const limb = mechanicsOfKind(mechs, 'limbs')[0];
            if (!stances.length && !limb) return null;
            return (
              <div className="sb-stances">
                {stances.map((st) => {
                  const on = token.stance?.name === st.name;
                  return (
                    <button
                      key={st.name}
                      className={`roll-btn ${on ? 'strong' : ''}`}
                      title={`${st.patch.note ?? ''}${st.trigger && st.trigger !== 'manual' ? ' · tự bật' : ''}${st.rounds ? ` · ${st.rounds} round` : ''}`}
                      onClick={() => send({ t: 'stance', tokenId: token.id, name: st.name, on: !on })}
                    >
                      {on ? '■ ' : '▶ '}
                      {st.name}
                    </button>
                  );
                })}
                {limb && (
                  <span className="sb-limbs" title={`${limb.from}: mất một chi khi một đòn gây hơn ${limb.loseOver} sát thương`}>
                    🦴 Chi {token.limbs ?? limb.count}/{limb.count}
                    <button className="link" onClick={() => send({ t: 'setLimbs', tokenId: token.id, limbs: (token.limbs ?? limb.count) - 1 })}>−</button>
                    <button className="link" onClick={() => send({ t: 'setLimbs', tokenId: token.id, limbs: Math.min(limb.count, (token.limbs ?? limb.count) + 1) })}>+</button>
                  </span>
                )}
              </div>
            );
          })()}
          {sb.traits.length > 0 && (
            <details className="sb-traits-view">
              <summary>Đặc điểm ({sb.traits.length})</summary>
              {sb.traits.map((t, i) => (
                <p key={i}>
                  <strong>
                    {autoFeatures.has(t.name.toLowerCase()) && <span className="mech-badge" title="App tự áp dụng đặc điểm này">⚙ </span>}
                    {t.name}.
                  </strong>{' '}
                  {t.description}
                </p>
              ))}
            </details>
          )}
          {legendary && (
            <details className="sb-traits-view" open>
              <summary>
                ⚡ Legendary actions ({token.legendaryActionsRemaining ?? legendary.perRound}/{legendary.perRound})
              </summary>
              {legendary.options.map((a, i) => (
                <p key={i} className={token.legendaryLocks?.includes(a.name) ? 'sb-leg-locked' : undefined}>
                  <strong>{a.name}.</strong> {a.description}
                  {token.legendaryLocks?.includes(a.name) && <em> (đã dùng — chờ lượt sau)</em>}
                </p>
              ))}
            </details>
          )}
          {sb.hasLairActions && (sb.lairActions?.length ?? 0) > 0 && (
            <details className="sb-traits-view">
              <summary>🏰 Lair actions</summary>
              {sb.lairActions!.map((a, i) => (
                <p key={i}>
                  <strong>{a.name}.</strong> {a.description}
                </p>
              ))}
            </details>
          )}
          {sb.spellcasting && (
            <details className="sb-traits-view" open>
              <summary>
                🔮 Phép (DC {sb.spellcasting.spellSaveDc} · {fmtMod(sb.spellcasting.spellAttackBonus)} đánh)
                {isDm && (
                  <button
                    className="roll-btn sm spell-picker-toggle"
                    title="Tìm & chọn phép bất kỳ trong SRD, cast bằng DC/mod của con quái này"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSpellPickerOpen((v) => !v);
                      setSpellSearch('');
                    }}
                  >
                    {spellPickerOpen ? '✕ đóng tìm phép' : '🔍 tìm phép khác'}
                  </button>
                )}
              </summary>
              {/* Inline, not a floating/fixed panel — avoids ever overlapping or fighting the
                  sidebar's own layout regardless of window width or scroll position. */}
              {spellPickerOpen && (
                <div className="monster-spell-picker">
                  <input
                    autoFocus
                    placeholder="Tìm phép (SRD)…"
                    value={spellSearch}
                    onChange={(e) => setSpellSearch(e.target.value)}
                  />
                  <div className="spell-picker-list">
                    {SRD_SPELLS.filter((d) =>
                      d.name.toLowerCase().includes(spellSearch.trim().toLowerCase()),
                    )
                      .slice(0, 60)
                      .map((def) => (
                        <button
                          key={def.id}
                          className="spell-picker-row"
                          onClick={() => {
                            const spell = monsterSpellFrom(def, sb.spellcasting!, `${token.id}-${def.id}-${Date.now()}`);
                            if (!spendFor(spell, true)) return;
                            beginMonsterCast(token.id, spell, sb.spellcasting!.spellAttackBonus);
                            setSpellPickerOpen(false);
                          }}
                        >
                          <span className="spell-picker-name">{def.name}</span>
                          <span className="spell-picker-meta">
                            {def.level ? `lv${def.level}` : 'cantrip'}
                            {def.school ? ` · ${def.school}` : ''}
                          </span>
                        </button>
                      ))}
                    {SRD_SPELLS.filter((d) =>
                      d.name.toLowerCase().includes(spellSearch.trim().toLowerCase()),
                    ).length === 0 && <p className="hint">Không tìm thấy phép nào khớp.</p>}
                  </div>
                </div>
              )}
              {!spellBlocks.length && sb.spellcasting.spellNames.map((name) => {
                const def = findCantrip(name);
                if (!def) return <p key={name} className="hint">{name} — không tìm thấy trong database</p>;
                const spell = monsterSpellFrom(def, sb.spellcasting!, `${token.id}-${def.id}`);
                return (
                  <div key={name} className="sb-act">
                    <span className="sb-act-name" title={spell.notes}>
                      {spell.name}
                      <em> · lv{spell.level}{spell.school ? ` ${spell.school}` : ''}</em>
                    </span>
                    <span className="sb-act-detail">
                      {spell.range ?? ''}
                      {spell.area ? ` · ${spell.area}` : ''}
                    </span>
                    {isDm && (
                      <button
                        className="roll-btn strong"
                        title="Chọn mục tiêu như người chơi cast từ char sheet"
                        onClick={() => spendFor(spell, true) && beginMonsterCast(token.id, spell, sb.spellcasting!.spellAttackBonus)}
                      >
                        🪄 ra phép
                      </button>
                    )}
                  </div>
                );
              })}
              {!spellBlocks.length && sb.spellcasting.spellNames.length === 0 && (
                <p className="hint">
                  Chưa gán tên phép cố định — bấm "🔍 tìm phép khác" để tra SRD và cast trực tiếp.
                </p>
              )}
            </details>
          )}
          {spellBlocks.map(({ from, parsed }) => {
            const sc = sb.spellcasting ?? { spellSaveDc: parsed.dc ?? 10, spellAttackBonus: parsed.attack ?? 0, spellNames: [] };
            const dc = parsed.dc ?? sc.spellSaveDc;
            const atk = parsed.attack ?? sc.spellAttackBonus;
            const cast = { ...sc, spellSaveDc: dc, spellAttackBonus: atk };
            const groups: { label: string; key?: string; max?: number; list: MonsterSpellEntry[] }[] = [];
            for (const e of parsed.entries) {
              const label = e.slotLevel ? `Cấp ${e.slotLevel}` : e.perDay ? `${e.perDay}/ngày` : 'Tùy ý';
              let g = groups.find((x) => x.label === label);
              if (!g) groups.push((g = { label, key: e.slotLevel ? `slot:${e.slotLevel}` : undefined, max: e.slotLevel ? e.slots : undefined, list: [] }));
              g.list.push(e);
            }
            return (
              <details key={from.name} className="sb-traits-view" open>
                <summary>
                  🔮 {from.name} (DC {dc} · {fmtMod(atk)} đánh)
                </summary>
                {groups.map((g) => (
                  <div key={g.label} className="sb-spell-group">
                    <p className="hint">
                      {g.label}
                      {g.key && ` · còn ${Math.max(0, (g.max ?? 0) - (token.actionUses?.[g.key] ?? 0))}/${g.max} slot`}
                    </p>
                    {g.list.map((e) => {
                      const def = findCantrip(e.name);
                      const k = e.perDay && !e.slotLevel ? `spell:${e.name.toLowerCase()}` : '';
                      const used = k ? (token.actionUses?.[k] ?? 0) : 0;
                      const spell = def ? monsterSpellFrom(def, cast, `${token.id}-${def.id}`) : undefined;
                      return (
                        <div key={e.name} className="sb-act">
                          <span className="sb-act-name" title={spell?.notes ?? 'Không có trong database phép — chỉ đếm lượt dùng'}>
                            {spell?.name ?? e.name}
                            {spell && <em> · lv{spell.level}</em>}
                            {k && (
                              <span className={`sb-limit ${used >= (e.perDay ?? 0) ? 'spent' : ''}`}> · còn {Math.max(0, (e.perDay ?? 0) - used)}/{e.perDay}</span>
                            )}
                          </span>
                          <span className="sb-act-detail">{spell ? `${spell.range ?? ''}${spell.area ? ` · ${spell.area}` : ''}` : 'homebrew'}</span>
                          {isDm && (
                            <button
                              className={`roll-btn ${spell ? 'strong' : ''}`}
                              onClick={() => {
                                if (spell) {
                                  if (!spendFor(spell, true) || !useSpellEntry(e)) return;
                                  beginMonsterCast(token.id, spell, atk);
                                } else useSpellEntry(e);
                              }}
                            >
                              {spell ? '🪄 ra phép' : '✓ dùng'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
                {isDm && parsed.entries.some((e) => e.perDay || e.slotLevel) && (
                  <button
                    className="link"
                    title="Đặt lại lượt phép/ngày và slot (nghỉ dài)"
                    onClick={() => {
                      const next = { ...(token.actionUses ?? {}) };
                      for (const key of Object.keys(next)) if (/^(spell|slot):/.test(key)) delete next[key];
                      send({ t: 'updateToken', id: token.id, patch: { actionUses: next } });
                    }}
                  >
                    ↺ hồi phép
                  </button>
                )}
              </details>
            );
          })}
          {sb.notes && <p className="hint">{sb.notes}</p>}
        </div>
      )}

      {/* A player with a character attacks from the sheet: this free-form box knows nothing of their weapon,
          Sneak Attack, riders or range (rolls made here lost all of it). */}
      {!isDm && myFighter && (
        <button
          className="primary attack-from-sheet"
          title="Mở tab Chiến đấu với mục tiêu này: đòn, tầm đánh và sát thương thêm lấy từ sheet"
          onClick={() => useStore.setState((s) => ({ pickedTokenId: token.id, openCombatReq: { n: (s.openCombatReq?.n ?? 0) + 1, sheetId: myFighter.id } }))}
        >
          ⚔ Đánh {token.label} bằng {myFighter.name}
        </button>
      )}
      {(isDm || !myFighter) && (
      <fieldset className="attack-box">
        <legend>Tấn công vào {token.label}</legend>
        <div className="attack-row">
          <select value={attackerId} onChange={(e) => setAttackerId(e.target.value)}>
            <option value="">— nguồn —</option>
            {tokens
              .filter((t) => t.id !== token.id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
          </select>
          <input value={atkName} onChange={(e) => setAtkName(e.target.value)} placeholder="Tên đòn" />
        </div>
        <div className="attack-row">
          <label>
            +Đánh
            <input value={atkBonus} onChange={(e) => setAtkBonus(e.target.value)} />
          </label>
          <label>
            Sát thương
            <input value={dmg} onChange={(e) => setDmg(e.target.value)} />
          </label>
          <DamageTypeSelect value={dmgType} onChange={setDmgType} />
        </div>
        <button
          className="primary"
          onClick={() =>
            attackRoll({
              label: attackerId
                ? `${tokens.find((t) => t.id === attackerId)?.label ?? ''} · ${atkName}`
                : atkName,
              attackBonus: Number(atkBonus) || 0,
              rollMode: sbRollMode,
              damageParts: [{ dice: dmg, type: dmgType ?? '' }],
              targetTokenId: token.id,
              attackerTokenId: attackerId || undefined,
            })
          }
        >
          Tung đòn tấn công
        </button>
      </fieldset>
      )}
    </div>
  );
}

/** DM-only: drag a stat block from the bestiary straight onto the map to spawn its token. */
function BestiaryPalette() {
  const bestiary = useStore((s) => s.room?.bestiary ?? []);
  const [q, setQ] = useState('');
  // Which groups are expanded while not searching; groups marked `open` start expanded.
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(BESTIARY_GROUPS.filter((g) => g.open).map((g) => g.key)),
  );
  if (bestiary.length === 0) return null;
  const searching = q.trim() !== '';
  const groups = groupBestiary(bestiary, q, BESTIARY_GROUPS);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const toggle = (k: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  return (
    <details className="mt-item" {...MT_GROUP}>
      <summary className="mt-btn" title={`Kéo quái vào bản đồ (${bestiary.length})`}>
        <IconSkull />
        <span className="mt-count">{bestiary.length}</span>
      </summary>
      <div className="token-palette bestiary-palette mt-flyout">
        <div className="mt-flyout-title">👹 Kéo quái vào bản đồ</div>
        <input
          className="bp-search"
          value={q}
          placeholder="Tìm tên / nguồn / tag / cr 3…"
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="bp-hint">
          {searching ? `${total} kết quả · ` : ''}giữ Shift khi thả = tung HP
        </div>
        <div className="bp-groups">
          {groups.map((g) => {
            const isOpen = searching || open.has(g.key);
            return (
              <div key={g.key} className={`bp-group ${isOpen ? 'open' : ''}`}>
                <button className="bp-group-head" onClick={() => toggle(g.key)} disabled={searching}>
                  <span className="bp-caret">{isOpen ? '▾' : '▸'}</span>
                  {g.label}
                  <span className="bp-group-n">{g.items.length}</span>
                </button>
                {isOpen && (
                  <div className="bp-rows">
                    {g.items.map((s) => (
                      <div
                        key={s.id}
                        className="bp-row"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/statblock-id', s.id);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        title={`Kéo "${s.name}" (CR ${s.cr || '?'}, AC ${s.ac}, HP ${s.maxHp}) vào bản đồ`}
                      >
                        <span
                          className="tp-dot"
                          style={
                            s.imageUrl ? { background: `center/cover url(${s.imageUrl})` } : { background: s.color }
                          }
                        />
                        <span className="bp-name">{s.name}</span>
                        {s.cr ? <span className="bp-cr">CR {s.cr}</span> : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {groups.length === 0 && <span className="hint">Không thấy.</span>}
        </div>
      </div>
    </details>
  );
}

/** DM-only: drag an NPC (from `room.bestiary`, tag "npc") straight onto the map to spawn its
 *  token — same mechanism as BestiaryPalette, filtered to the story-NPC subset so they don't
 *  get lost in the monster list. Entries land here once opened/spawned from the NPC tab. */
function NpcPalette() {
  const bestiary = useStore((s) => s.room?.bestiary ?? []);
  const [q, setQ] = useState('');
  const npcs = bestiary.filter((s) => s.tags.includes('npc'));
  if (npcs.length === 0) return null;
  const term = q.trim().toLowerCase();
  const list = npcs
    .filter((s) => !term || `${s.name} ${s.cr} ${(s.tags ?? []).join(' ')}`.toLowerCase().includes(term))
    .slice(0, 40);
  return (
    <details className="mt-item" {...MT_GROUP}>
      <summary className="mt-btn" title={`Kéo NPC vào bản đồ (${npcs.length})`}>
        <IconHood />
        <span className="mt-count">{npcs.length}</span>
      </summary>
      <div className="token-palette npc-palette mt-flyout">
      <div className="mt-flyout-title">🧑‍🤝‍🧑 Kéo NPC vào bản đồ</div>
      <input
        className="bp-search"
        value={q}
        placeholder="Tìm NPC… (giữ Shift khi thả = tung HP)"
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="tp-list">
        {list.map((s) => (
          <div
            key={s.id}
            className="tp-chip"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('text/statblock-id', s.id);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            title={`Kéo "${s.name}" (CR ${s.cr || '?'}, AC ${s.ac}, HP ${s.maxHp}) vào bản đồ`}
          >
            <span
              className="tp-dot"
              style={s.imageUrl ? { background: `center/cover url(${s.imageUrl})` } : { background: s.color }}
            />
            {s.name}
            {s.cr ? <small> · CR {s.cr}</small> : null}
          </div>
        ))}
        {list.length === 0 && <span className="hint">Không thấy.</span>}
      </div>
      </div>
    </details>
  );
}

/** Drag a character's chip onto the map — a "token bank" for player characters, mirroring
 *  BestiaryPalette's drag-to-spawn for monsters. Reuses the sheet's existing token if it's
 *  already on this scene, otherwise places (and links) a fresh one, e.g. after switching maps. */
function CharacterPalette() {
  const sheets = useStore((s) => s.room?.sheets ?? []);
  const isDm = useStore((s) => s.isDm());
  const meId = useStore((s) => s.participantId);
  const list = sheets.filter((s) => isDm || s.ownerId === meId);
  if (list.length === 0) return null;
  return (
    <details className="mt-item" {...MT_GROUP}>
      <summary className="mt-btn" title={`Kéo nhân vật vào bản đồ (${list.length})`}>
        <IconHelm />
        <span className="mt-count">{list.length}</span>
      </summary>
      <div className="token-palette mt-flyout">
      <div className="mt-flyout-title">🧑 Kéo nhân vật vào bản đồ</div>
      <div className="tp-list">
        {list.map((s) => (
          <div
            key={s.id}
            className="tp-chip"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('text/sheet-id', s.id);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            title={`Kéo "${s.name}" vào bản đồ — đặt token đại diện tại đây (dùng lại token cũ nếu đã có trên map này)`}
          >
            <span
              className="tp-dot"
              style={s.tokenLook?.imageUrl ? { background: `center/cover url(${s.tokenLook.imageUrl})` } : { background: s.tokenLook?.color ?? '#c0392b' }}
            />
            {s.name}
          </div>
        ))}
      </div>
      </div>
    </details>
  );
}

const NO_LIB: never[] = [];

/** The room's token library: saved token art (made with 🖼, or deleted from a map) — drag one back onto the map. */
function TokenLibraryPalette() {
  const lib = useStore((s) => s.room?.tokenLibrary) ?? NO_LIB;
  const isDm = useStore((s) => s.isDm());
  const meId = useStore((s) => s.participantId);
  const send = useStore((s) => s.send);
  if (lib.length === 0) return null;
  return (
    <details className="mt-item" {...MT_GROUP}>
      <summary className="mt-btn" title={`Kho token: kéo token đã lưu vào bản đồ (${lib.length})`}>
        <IconChest />
        <span className="mt-count">{lib.length}</span>
      </summary>
      <div className="token-palette mt-flyout">
        <div className="mt-flyout-title">🗃 Kho token — kéo vào bản đồ</div>
        <div className="tp-list">
          {lib.map((e) => (
            <div
              key={e.id}
              className="tp-chip"
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.setData('text/lib-id', e.id);
                ev.dataTransfer.effectAllowed = 'copy';
              }}
              title={`Kéo "${e.label}" vào bản đồ để đặt lại token này`}
            >
              <span className="tp-dot" style={{ background: `center/cover url(${e.imageUrl})` }} />
              {e.label}
              {(isDm || e.ownerId === meId) && (
                <button
                  className="tp-x"
                  title="Xóa khỏi kho (token đang trên bản đồ không bị ảnh hưởng)"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (window.confirm(`Xóa "${e.label}" khỏi kho token?`)) send({ t: 'tokenLibRemove', id: e.id });
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

/** Memoised: takes no props, so it only re-renders when its own store selectors change. */
export const BattleMap = memo(BattleMapImpl);
