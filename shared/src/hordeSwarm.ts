/**
 * Horde swarm (DM tool): a soft time limit with no real clock. Every long rest of the party, the horde
 * attacks every settlement the DM tracks. Each side is a single score:
 *  - a settlement's score is its supplies; supplies shrink by `decay` after every night (they are eaten);
 *  - the horde's score is one number for the whole region (it hits every settlement at full strength).
 * If the horde's score beats a settlement's, the settlement loses: the difference is taken from its
 * supplies and added to the horde. A settlement whose supplies reach 0 falls. A settlement the player
 * characters fight for that night always wins (no loss), though it still eats its supplies.
 * Every change is logged with a snapshot so the latest one can be undone.
 */

export const HORDE_LOG_MAX = 100;

export interface HordeSettlement {
  id: string;
  name: string;
  /** Score = supplies left. */
  supplies: number;
  /** Supplies eaten per night; undefined = the tracker's default `decay`. */
  decay?: number;
  /** Fell (supplies hit 0). Skipped by later nights until the DM restores it. */
  lost?: boolean;
  note?: string;
}

export type HordeOutcome = 'defended' | 'held' | 'beaten' | 'fell';

export interface HordeNightResult {
  settlementId: string;
  /** Supplies before the night. */
  before: number;
  /** Horde score it faced. */
  horde: number;
  outcome: HordeOutcome;
  /** Points the horde won here (0 unless beaten / fell). */
  diff: number;
  /** Supplies eaten after the fight. */
  eaten: number;
  /** Supplies after the night. */
  after: number;
}

export type HordeEventKind = 'night' | 'horde' | 'supplies';

export interface HordeEvent {
  id: string;
  ts: number;
  kind: HordeEventKind;
  label: string;
  hordeBefore: number;
  hordeAfter: number;
  /** Nights: one line per settlement that was still standing. */
  results?: HordeNightResult[];
  /** Supply changes: who and by how much. */
  changes?: { settlementId: string; delta: number }[];
  /** State before the event (for undo). */
  snapshot: { horde: number; settlements: HordeSettlement[] };
}

export interface HordeState {
  horde: number;
  /** Default supplies eaten per night. */
  decay: number;
  settlements: HordeSettlement[];
  log: HordeEvent[];
}

export function emptyHorde(): HordeState {
  return { horde: 0, decay: 1, settlements: [], log: [] };
}

const int = (v: unknown, min = 0) => Math.max(min, Math.round(Number(v) || 0));

export function normalizeSettlement(s: Partial<HordeSettlement>): HordeSettlement {
  const supplies = int(s.supplies);
  return {
    id: String(s.id ?? ''),
    name: String(s.name ?? '').trim().slice(0, 80) || '?',
    supplies,
    decay: s.decay === undefined || s.decay === null || (s.decay as unknown) === '' ? undefined : int(s.decay),
    lost: supplies <= 0 ? true : s.lost ? true : undefined,
    note: s.note ? String(s.note).slice(0, 1000) : undefined,
  };
}

export function normalizeHorde(h: Partial<HordeState> | undefined): HordeState {
  const seen = new Set<string>();
  const settlements = (Array.isArray(h?.settlements) ? h!.settlements : [])
    .map((s, i) => normalizeSettlement({ ...s, id: s?.id || `s${i + 1}` }))
    .filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
  return {
    horde: int(h?.horde),
    decay: h?.decay === undefined ? 1 : int(h.decay),
    settlements,
    log: Array.isArray(h?.log) ? h!.log.slice(-HORDE_LOG_MAX) : [],
  };
}

const snap = (h: HordeState) => ({ horde: h.horde, settlements: h.settlements.map((s) => ({ ...s })) });
const push = (h: HordeState, e: HordeEvent): HordeEvent[] => [...h.log, e].slice(-HORDE_LOG_MAX);

/**
 * One night of the swarm (call it once per party long rest). `defended` = settlements the player
 * characters fight for tonight: the horde is sure to lose there. Every standing settlement faces the
 * horde score from the start of the night, so the order of settlements never matters.
 */
export function resolveHordeNight(
  h: HordeState,
  opts: { defended?: string[]; label?: string },
  meta: { id: string; ts: number },
): HordeState {
  const defended = new Set(opts.defended ?? []);
  const H = h.horde;
  let gain = 0;
  const results: HordeNightResult[] = [];
  const settlements = h.settlements.map((s) => {
    if (s.lost) return s;
    const before = s.supplies;
    let outcome: HordeOutcome;
    let diff = 0;
    let left = before;
    if (defended.has(s.id)) outcome = 'defended';
    else if (H > before) {
      diff = H - before;
      left = Math.max(0, before - diff);
      gain += diff;
      outcome = 'beaten';
    } else outcome = 'held';
    const eaten = Math.min(left, s.decay ?? h.decay);
    const after = left - eaten;
    // out of supplies = it falls, even after a won night (it starved)
    if (after <= 0) outcome = 'fell';
    results.push({ settlementId: s.id, before, horde: H, outcome, diff, eaten, after });
    return { ...s, supplies: after, lost: after <= 0 ? true : undefined };
  });
  const next = { ...h, horde: H + gain, settlements };
  return {
    ...next,
    log: push(h, { ...meta, kind: 'night', label: opts.label || 'Đêm horde', hordeBefore: H, hordeAfter: H + gain, results, snapshot: snap(h) }),
  };
}

/** Change the horde score by hand (an NPC died → +1, the party burned a nest → −3…). */
export function adjustHorde(h: HordeState, delta: number, label: string, meta: { id: string; ts: number }): HordeState {
  const d = Math.round(Number(delta) || 0);
  if (!d) return h;
  const after = Math.max(0, h.horde + d);
  return { ...h, horde: after, log: push(h, { ...meta, kind: 'horde', label: label || (d > 0 ? 'Horde mạnh lên' : 'Horde yếu đi'), hordeBefore: h.horde, hordeAfter: after, snapshot: snap(h) }) };
}

/** Bring supplies to (or take them from) settlements. A fallen settlement given supplies stands again. */
export function adjustSupplies(
  h: HordeState,
  changes: { settlementId: string; delta: number }[],
  label: string,
  meta: { id: string; ts: number },
): HordeState {
  const clean = changes.map((c) => ({ settlementId: c.settlementId, delta: Math.round(Number(c.delta) || 0) })).filter((c) => c.delta && h.settlements.some((s) => s.id === c.settlementId));
  if (!clean.length) return h;
  const settlements = h.settlements.map((s) => {
    const d = clean.filter((c) => c.settlementId === s.id).reduce((a, c) => a + c.delta, 0);
    if (!d) return s;
    const supplies = Math.max(0, s.supplies + d);
    return { ...s, supplies, lost: supplies <= 0 ? true : undefined };
  });
  return { ...h, settlements, log: push(h, { ...meta, kind: 'supplies', label: label || 'Tiếp tế', hordeBefore: h.horde, hordeAfter: h.horde, changes: clean, snapshot: snap(h) }) };
}

export function undoHorde(h: HordeState): HordeState {
  const last = h.log.at(-1);
  if (!last) return h;
  // keep settlements added after the event; restore the ones the event touched
  const old = new Map(last.snapshot.settlements.map((s) => [s.id, s]));
  return { ...h, horde: last.snapshot.horde, settlements: h.settlements.map((s) => (old.has(s.id) ? { ...s, supplies: old.get(s.id)!.supplies, lost: old.get(s.id)!.lost } : s)), log: h.log.slice(0, -1) };
}

/** Nights until a settlement falls if nothing changes (no fights won by the party, horde as it is now). */
export function nightsLeft(s: HordeSettlement, h: Pick<HordeState, 'horde' | 'decay'>): number {
  if (s.lost) return 0;
  let sup = s.supplies;
  let H = h.horde;
  for (let n = 1; n <= 99; n++) {
    if (H > sup) {
      const diff = H - sup;
      sup = Math.max(0, sup - diff);
      H += diff;
    }
    sup -= Math.min(sup, s.decay ?? h.decay);
    if (sup <= 0) return n;
  }
  return Infinity;
}
