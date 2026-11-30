/**
 * World influence (DM tool): the setting's powers share a fixed pool of influence points. Whatever one
 * faction gains the others lose, in proportion to what they hold, so the pool always sums to
 * `WORLD_INFLUENCE_TOTAL`. Player deeds and world events move points; factions with a stance toward
 * the one that moved react (rivals claw some of a gain back, allies ride it, rivals of a loser pounce).
 * Factions flagged `eldritch` (and the factions serving them) add up to an "eldritch influence" gauge
 * on the same 0–1000 scale as a beckoning-style counter. Faction names live in campaign data, not here.
 */

export const WORLD_INFLUENCE_TOTAL = 1000;
export const WORLD_INFLUENCE_LOG_MAX = 200;
export const DEFAULT_REACTION_PCT = 20;

/** −2 sworn enemies, −1 rivals, 0 indifferent, +1 friendly, +2 allied / servant. */
export type FactionStance = -2 | -1 | 0 | 1 | 2;

export interface WorldFaction {
  id: string;
  name: string;
  color: string;
  points: number;
  /** An eldritch power (an outer god…): counts toward the eldritch gauge, as do factions serving it. */
  eldritch?: boolean;
  /** The faction this one serves (knowingly or not). */
  patronId?: string;
  /** DM notes: goals, leaders, what moves it. */
  note?: string;
}

export interface InfluenceChange {
  factionId: string;
  delta: number;
}

export type InfluenceEventKind = 'player' | 'world' | 'edit';

export interface InfluenceEvent {
  id: string;
  ts: number;
  label: string;
  kind: InfluenceEventKind;
  /** Net change per faction (direct + share-out + reactions), non-zero only. */
  changes: InfluenceChange[];
  /** Points before the event, for undo. */
  before: Record<string, number>;
  /** One line per reaction that fired. */
  reactions?: string[];
}

export interface WorldInfluenceState {
  factions: WorldFaction[];
  /** Stance between two factions, keyed by `relationKey(a, b)` (symmetric). */
  relations: Record<string, FactionStance>;
  log: InfluenceEvent[];
  /** Reaction strength, % of the gain/loss at stance ±2 (half that at ±1). */
  reactionPct?: number;
}

export function emptyWorldInfluence(): WorldInfluenceState {
  return { factions: [], relations: {}, log: [], reactionPct: DEFAULT_REACTION_PCT };
}

export function relationKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function stanceBetween(w: Pick<WorldInfluenceState, 'relations'>, a: string, b: string): FactionStance {
  if (a === b) return 0;
  return w.relations[relationKey(a, b)] ?? 0;
}

const TIERS: { min: number; label: string }[] = [
  { min: 450, label: 'Bá chủ' },
  { min: 300, label: 'Thống trị' },
  { min: 200, label: 'Hùng mạnh' },
  { min: 100, label: 'Đáng kể' },
  { min: 50, label: 'Yếu thế' },
  { min: 1, label: 'Tàn lụi' },
  { min: 0, label: 'Bị xóa sổ' },
];
export function influenceTier(points: number): string {
  return (TIERS.find((t) => points >= t.min) ?? TIERS[TIERS.length - 1]).label;
}

/** Eldritch factions plus everything serving one (directly or through a chain of patrons). */
export function eldritchInfluence(w: Pick<WorldInfluenceState, 'factions'>): number {
  const byId = new Map(w.factions.map((f) => [f.id, f]));
  const isEldritch = (f: WorldFaction): boolean => {
    const seen = new Set<string>();
    for (let cur: WorldFaction | undefined = f; cur && !seen.has(cur.id); cur = cur.patronId ? byId.get(cur.patronId) : undefined) {
      if (cur.eldritch) return true;
      seen.add(cur.id);
    }
    return false;
  };
  return w.factions.filter(isEldritch).reduce((s, f) => s + f.points, 0);
}

/** Split `amount` (integer ≥ 0) over `weights` with largest remainders; equal split if every weight is 0. */
function splitInt(amount: number, weights: Record<string, number>): Record<string, number> {
  const ids = Object.keys(weights);
  const out: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  if (!ids.length || amount <= 0) return out;
  let sum = ids.reduce((s, id) => s + Math.max(0, weights[id]), 0);
  const w = sum > 0 ? weights : Object.fromEntries(ids.map((id) => [id, 1]));
  if (sum <= 0) sum = ids.length;
  const raw = ids.map((id) => ({ id, v: (amount * Math.max(0, w[id])) / sum }));
  let left = amount;
  for (const r of raw) {
    out[r.id] = Math.floor(r.v);
    left -= out[r.id];
  }
  raw.sort((a, b) => b.v - Math.floor(b.v) - (a.v - Math.floor(a.v)) || a.id.localeCompare(b.id));
  for (let i = 0; left > 0; i = (i + 1) % raw.length, left--) out[raw[i].id]++;
  return out;
}

/**
 * Apply direct deltas to a points map, zero-sum: the net is taken from (or handed to) every faction
 * without a direct delta, in proportion to its points. Nobody drops below 0; a gain is capped at what
 * the others can give. Returns the new points.
 */
export function zeroSumApply(
  points: Record<string, number>,
  deltas: Record<string, number>,
  /** Factions that neither pay nor receive the share-out. */
  exclude: string[] = [],
): Record<string, number> {
  const next = { ...points };
  const direct = Object.keys(deltas).filter((id) => id in next && deltas[id]);
  const others = Object.keys(next).filter((id) => !direct.includes(id) && !exclude.includes(id));
  // clamp losses at the faction's points
  const applied: Record<string, number> = {};
  for (const id of direct) applied[id] = Math.max(-next[id], Math.round(deltas[id]));
  let net = direct.reduce((s, id) => s + applied[id], 0);
  const pool = others.reduce((s, id) => s + next[id], 0);
  if (!others.length) {
    // nobody to trade with: only the balanced part of the deltas can happen
    if (net !== 0) return next;
  } else if (net > pool) {
    // more gain than the others hold: scale the gains down
    const gains = direct.filter((id) => applied[id] > 0);
    const losses = -direct.filter((id) => applied[id] < 0).reduce((s, id) => s + applied[id], 0);
    const allowed = pool + losses;
    const g = splitInt(allowed, Object.fromEntries(gains.map((id) => [id, applied[id]])));
    for (const id of gains) applied[id] = g[id];
    net = pool;
  }
  for (const id of direct) next[id] += applied[id];
  if (net > 0) {
    const take = splitInt(net, Object.fromEntries(others.map((id) => [id, next[id]])));
    for (const id of others) next[id] -= take[id];
  } else if (net < 0) {
    const give = splitInt(-net, Object.fromEntries(others.map((id) => [id, next[id]])));
    for (const id of others) next[id] += give[id];
  }
  return next;
}

function pointsOf(w: WorldInfluenceState): Record<string, number> {
  return Object.fromEntries(w.factions.map((f) => [f.id, f.points]));
}
function withPoints(w: WorldInfluenceState, pts: Record<string, number>): WorldInfluenceState {
  return { ...w, factions: w.factions.map((f) => ({ ...f, points: pts[f.id] ?? f.points })) };
}

/**
 * One influence event: direct changes (zero-sum), then — if `react` — the reactions of factions with a
 * stance toward the ones that moved. Reactions are a single round (they don't trigger more reactions).
 */
export function applyInfluence(
  w: WorldInfluenceState,
  input: { label: string; kind: InfluenceEventKind; changes: InfluenceChange[]; react?: boolean },
  meta: { id: string; ts: number },
): WorldInfluenceState {
  const before = pointsOf(w);
  const deltas: Record<string, number> = {};
  for (const c of input.changes) if (c.factionId in before && c.delta) deltas[c.factionId] = (deltas[c.factionId] ?? 0) + Math.round(c.delta);
  const movers = Object.keys(deltas);
  // with reactions on, a mover's sworn allies / servants (+2) neither pay for its gain nor profit from its loss
  const sworn = input.react ? w.factions.filter((f) => !(f.id in deltas) && movers.some((m) => stanceBetween(w, m, f.id) === 2)).map((f) => f.id) : [];
  let pts = zeroSumApply(before, deltas, sworn);
  if (sworn.length && Object.values(pts).every((v, i) => v === Object.values(before)[i])) pts = zeroSumApply(before, deltas);
  const reactions: string[] = [];
  if (input.react) {
    // One round of reactions per faction that moved. The reaction budget is `reactionPct` of its change
    // for rivals and the same again for allies, split by how strongly each feels (±2 counts double ±1).
    const pct = (w.reactionPct ?? DEFAULT_REACTION_PCT) / 100;
    const name = (id: string) => w.factions.find((f) => f.id === id)?.name ?? id;
    const moved = movers.map((id) => ({ id, d: pts[id] - before[id] })).filter((m) => m.d !== 0);
    for (const m of moved) {
      const budget = Math.round(Math.abs(m.d) * pct);
      if (budget <= 0) continue;
      const others = w.factions.filter((f) => !(f.id in deltas));
      const rivals = others.filter((f) => stanceBetween(w, m.id, f.id) < 0);
      // allies ride a gain; only sworn allies / servants are dragged down by a loss
      const allies = others.filter((f) => (m.d > 0 ? stanceBetween(w, m.id, f.id) > 0 : stanceBetween(w, m.id, f.id) === 2));
      if (rivals.length) {
        // rivals claw back part of a gain, or pounce on a loser — either way the points come from the mover
        const share = splitInt(Math.min(budget, pts[m.id]), Object.fromEntries(rivals.map((f) => [f.id, -stanceBetween(w, m.id, f.id)])));
        for (const f of rivals) {
          const take = Math.min(share[f.id], pts[m.id]);
          if (take <= 0) continue;
          pts = { ...pts, [m.id]: pts[m.id] - take, [f.id]: pts[f.id] + take };
          reactions.push(`${f.name} ${m.d > 0 ? 'phản công' : 'thừa thế lấn'} ${name(m.id)}: +${take}`);
        }
      }
      if (allies.length) {
        const share = splitInt(budget, Object.fromEntries(allies.map((f) => [f.id, stanceBetween(w, m.id, f.id)])));
        const sign = m.d > 0 ? 1 : -1;
        const prev = pts;
        pts = zeroSumApply(pts, Object.fromEntries(allies.map((f) => [f.id, sign * share[f.id]])), [m.id, ...allies.map((f) => f.id)]);
        for (const f of allies) {
          const got = pts[f.id] - prev[f.id];
          if (got) reactions.push(`${f.name} ${got > 0 ? 'hưởng lây từ' : 'bị kéo theo'} ${name(m.id)}: ${got > 0 ? '+' : ''}${got}`);
        }
      }
    }
  }
  const changes = Object.keys(pts)
    .map((id) => ({ factionId: id, delta: pts[id] - before[id] }))
    .filter((c) => c.delta !== 0);
  const event: InfluenceEvent = {
    id: meta.id,
    ts: meta.ts,
    label: input.label.trim() || 'Thay đổi ảnh hưởng',
    kind: input.kind,
    changes,
    before,
    ...(reactions.length ? { reactions } : {}),
  };
  return { ...withPoints(w, pts), log: [...w.log, event].slice(-WORLD_INFLUENCE_LOG_MAX) };
}

/** Undo the latest event: factions still present get their old points back, the pool is re-balanced. */
export function undoInfluence(w: WorldInfluenceState): WorldInfluenceState {
  const last = w.log[w.log.length - 1];
  if (!last) return w;
  const pts = Object.fromEntries(w.factions.map((f) => [f.id, last.before[f.id] ?? f.points]));
  return { ...withPoints(w, rebalance(pts)), log: w.log.slice(0, -1) };
}

/** Scale points so they sum to the total exactly (largest remainders); all-zero → equal shares. */
export function rebalance(points: Record<string, number>, total = WORLD_INFLUENCE_TOTAL): Record<string, number> {
  const ids = Object.keys(points);
  if (!ids.length) return {};
  return splitInt(total, Object.fromEntries(ids.map((id) => [id, Math.max(0, points[id] || 0)])));
}

/** Add a faction with `points` taken from everyone else in proportion. */
export function addFaction(w: WorldInfluenceState, f: WorldFaction): WorldInfluenceState {
  if (!w.factions.length) return { ...w, factions: [{ ...f, points: WORLD_INFLUENCE_TOTAL }] };
  const want = Math.max(0, Math.min(WORLD_INFLUENCE_TOTAL, Math.round(f.points || 0)));
  const pts = zeroSumApply({ ...pointsOf(w), [f.id]: 0 }, { [f.id]: want });
  return withPoints({ ...w, factions: [...w.factions, { ...f, points: 0 }] }, pts);
}

/** Remove a faction: its points go back to the others in proportion; its relations go too. */
export function removeFaction(w: WorldInfluenceState, id: string): WorldInfluenceState {
  const gone = w.factions.find((f) => f.id === id);
  if (!gone) return w;
  const pts = zeroSumApply(pointsOf(w), { [id]: -gone.points });
  delete pts[id];
  const relations = Object.fromEntries(Object.entries(w.relations).filter(([k]) => !k.split('|').includes(id)));
  const factions = w.factions
    .filter((f) => f.id !== id)
    .map(({ patronId, ...f }) => ({ ...f, points: pts[f.id], ...(patronId && patronId !== id ? { patronId } : {}) }));
  return { ...w, factions, relations };
}

/** Clean up whatever a save/seed brings in: unique ids, sane fields, points summing to the total. */
export function normalizeWorldInfluence(raw: Partial<WorldInfluenceState> | null | undefined): WorldInfluenceState {
  const seen = new Set<string>();
  const factions: WorldFaction[] = [];
  for (const f of raw?.factions ?? []) {
    if (!f || typeof f.id !== 'string' || !f.id || seen.has(f.id)) continue;
    seen.add(f.id);
    factions.push({
      id: f.id,
      name: String(f.name || f.id).slice(0, 80),
      color: typeof f.color === 'string' && f.color ? f.color : '#888888',
      points: Math.max(0, Math.round(Number(f.points) || 0)),
      ...(f.eldritch ? { eldritch: true } : {}),
      ...(f.patronId ? { patronId: f.patronId } : {}),
      ...(f.note ? { note: String(f.note).slice(0, 4000) } : {}),
    });
  }
  for (const f of factions) if (f.patronId && (f.patronId === f.id || !seen.has(f.patronId))) delete f.patronId;
  const sum = factions.reduce((s, f) => s + f.points, 0);
  if (factions.length && sum !== WORLD_INFLUENCE_TOTAL) {
    const pts = rebalance(Object.fromEntries(factions.map((f) => [f.id, f.points])));
    for (const f of factions) f.points = pts[f.id];
  }
  const relations: Record<string, FactionStance> = {};
  for (const [k, v] of Object.entries(raw?.relations ?? {})) {
    const [a, b] = k.split('|');
    const s = Math.max(-2, Math.min(2, Math.round(Number(v) || 0))) as FactionStance;
    if (a && b && a !== b && seen.has(a) && seen.has(b) && s) relations[relationKey(a, b)] = s;
  }
  const pct = Number(raw?.reactionPct);
  return {
    factions,
    relations,
    log: Array.isArray(raw?.log) ? raw!.log.slice(-WORLD_INFLUENCE_LOG_MAX) : [],
    reactionPct: Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : DEFAULT_REACTION_PCT,
  };
}
