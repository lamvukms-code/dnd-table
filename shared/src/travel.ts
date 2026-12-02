/**
 * Travel between places and the table's "cinematics": a party rest or a journey shown to everyone as a
 * short full-screen animation. The DM keeps a list of places (pinned on a city map image, x/y in 0..1,
 * or off the map) and random-encounter tables; during a journey the DM may roll on a table, and a hit
 * stops the party on the road until the DM resumes or ends the trip.
 */

export type TravelMode = 'walk' | 'carriage' | 'boat' | 'other';
export const TRAVEL_MODE_VI: Record<TravelMode, string> = { walk: 'Đi bộ', carriage: 'Xe ngựa', boat: 'Thuyền', other: 'Khác' };

export interface TravelLocation {
  id: string;
  name: string;
  /** Position on the travel map image (0..1). Unset = off the map (a parchment journey). */
  x?: number;
  y?: number;
  /** The scene the table switches to on arrival. */
  sceneId?: string;
  /** The encounter table rolled by default on the way here. */
  tableId?: string;
  note?: string;
}

export interface EncounterMonster {
  statblockId?: string;
  name: string;
  /** How many: a number or dice ("1d4+1"). */
  count: string;
}

export interface EncounterEntry {
  /** Inclusive roll range on the table's die. */
  min: number;
  max: number;
  text: string;
  monsters?: EncounterMonster[];
}

export interface EncounterTable {
  id: string;
  name: string;
  /** Sides of the table's die (6, 20, 100…). */
  die: number;
  /** Chance (%) that a roll finds anything at all; 100 = always roll on the table. */
  chance: number;
  entries: EncounterEntry[];
}

export interface TravelState {
  locations: TravelLocation[];
  tables: EncounterTable[];
  /** The map image travel is drawn on (a path under /art/). */
  mapUrl?: string;
  /** Where the party is now (the last place it arrived at). */
  currentId?: string;
}

export interface EncounterResult {
  tableName: string;
  chanceRoll?: number;
  hit: boolean;
  roll?: number;
  text?: string;
  monsters?: { statblockId?: string; name: string; count: number }[];
}

export interface TravelPoint {
  name: string;
  x?: number;
  y?: number;
}

export type Cinematic =
  | { id: string; kind: 'rest'; rest: 'short' | 'long'; startedAt: number; durationMs: number }
  | {
      id: string;
      kind: 'travel';
      /** Bumped on every resume, so clients restart their clock from `base`. */
      seq: number;
      startedAt: number;
      durationMs: number;
      /** Progress (0..1) at `startedAt`. */
      base: number;
      /** Stopped here (an encounter): progress frozen until the DM resumes. */
      pausedAt?: number;
      from: TravelPoint | null;
      to: TravelPoint;
      /** Drawn on the map image (both ends pinned), else on parchment. */
      onMap: boolean;
      mapUrl?: string;
      hours: number;
      mode: TravelMode;
      toId?: string;
      arriveSceneId?: string;
      encounter?: { at: number; hit: boolean; publicText: string; detail?: EncounterResult };
    };

export const REST_CINEMATIC_MS = { short: 3800, long: 6500 } as const;
export const DEFAULT_TRAVEL_MAP = '/art/travel/city.webp';

/** Animation length for a journey: a few seconds, longer for longer trips, never tedious. */
export function travelDurationMs(hours: number): number {
  return Math.round(Math.min(14000, Math.max(5000, 4000 + hours * 1500)));
}

/** Journey progress (0..1) at `now` (server clock). */
export function travelProgress(c: Extract<Cinematic, { kind: 'travel' }>, now: number): number {
  if (c.pausedAt !== undefined) return c.pausedAt;
  return Math.min(1, Math.max(0, c.base + (now - c.startedAt) / c.durationMs));
}

/** The row a roll lands on. */
export function encounterEntryFor(t: EncounterTable, roll: number): EncounterEntry | undefined {
  return t.entries.find((e) => roll >= e.min && roll <= e.max);
}

/**
 * One random-encounter check: first the chance (d100 ≤ chance), then the table's die. `die(n)` rolls
 * 1..n; `count(notation)` rolls a monster count. Pure, so the server and tests share it.
 */
export function rollEncounter(t: EncounterTable, die: (sides: number) => number, count: (notation: string) => number): EncounterResult {
  const chance = Math.max(0, Math.min(100, t.chance));
  let chanceRoll: number | undefined;
  if (chance < 100) {
    chanceRoll = die(100);
    if (chanceRoll > chance) return { tableName: t.name, chanceRoll, hit: false };
  }
  const roll = die(Math.max(1, t.die));
  const e = encounterEntryFor(t, roll);
  // a row the die misses, or a blank row (no text, no monsters), is "nothing happens"
  if (!e || (!e.text.trim() && !e.monsters?.length)) return { tableName: t.name, chanceRoll, hit: false, roll };
  return {
    tableName: t.name,
    chanceRoll,
    hit: true,
    roll,
    text: e.text,
    monsters: (e.monsters ?? []).map((m) => ({ statblockId: m.statblockId, name: m.name, count: Math.max(1, count(m.count || '1')) })),
  };
}

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');
const unit = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined);
const int = (v: unknown, d: number, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);

/** Clean up a travel state from a save, a seed file or the DM's editor. */
export function normalizeTravel(raw: unknown): TravelState {
  const r = (raw ?? {}) as Partial<TravelState>;
  const tables: EncounterTable[] = [];
  const tableIds = new Set<string>();
  for (const t of Array.isArray(r.tables) ? r.tables : []) {
    const id = str(t?.id, 60);
    if (!id || tableIds.has(id)) continue;
    tableIds.add(id);
    const die = int(t.die, 20, 1, 1000);
    tables.push({
      id,
      name: str(t.name, 80) || id,
      die,
      chance: int(t.chance, 100, 0, 100),
      entries: (Array.isArray(t.entries) ? t.entries : []).slice(0, 100).map((e) => {
        const min = int(e?.min, 1, 1, die);
        return {
          min,
          max: Math.max(min, int(e?.max, min, 1, die)),
          text: str(e?.text, 1000),
          monsters: Array.isArray(e?.monsters)
            ? e.monsters.slice(0, 12).map((m) => ({ statblockId: str(m?.statblockId, 80) || undefined, name: str(m?.name, 80), count: str(m?.count, 20) || '1' })).filter((m) => m.name)
            : undefined,
        };
      }),
    });
  }
  const locations: TravelLocation[] = [];
  const locIds = new Set<string>();
  for (const l of Array.isArray(r.locations) ? r.locations : []) {
    const id = str(l?.id, 60);
    if (!id || locIds.has(id)) continue;
    locIds.add(id);
    const x = unit(l.x);
    const y = unit(l.y);
    const tableId = str(l.tableId, 60);
    locations.push({
      id,
      name: str(l.name, 80) || id,
      ...(x !== undefined && y !== undefined ? { x, y } : {}),
      sceneId: str(l.sceneId, 60) || undefined,
      tableId: tableIds.has(tableId) ? tableId : undefined,
      note: str(l.note, 500) || undefined,
    });
  }
  const mapUrl = str(r.mapUrl, 200);
  const currentId = str(r.currentId, 60);
  return {
    locations,
    tables,
    mapUrl: mapUrl.startsWith('/art/') ? mapUrl : undefined,
    currentId: locIds.has(currentId) ? currentId : undefined,
  };
}
