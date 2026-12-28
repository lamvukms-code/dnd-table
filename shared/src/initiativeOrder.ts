import { compareInitiative, sortInitiative } from './godsBane.js';
import type { Initiative, InitiativeEntry } from './types.js';

/**
 * DM reordering of the initiative list (time-bending bosses, "you act next", delaying a turn…).
 *
 * While combat runs the list is in rotation order: `entries[0]` acts now and the round ends after
 * `n - turnIndex` more turns, so the entries at the back (`hasGone`) act next round. A reorder may put
 * another entry in front (it takes the turn now, the interrupted one acts later) and re-derives who
 * still acts this round from the position: dropping an entry into the "this round" part gives it a
 * turn this round, pushing one past the divider moves it to next round.
 */
export type InitOrderInit = Pick<Initiative, 'entries' | 'running' | 'turnIndex' | 'manual'>;

/** How many entries, counted from the front, still act this round (the active one included). */
export function initThisRoundCount(init: InitOrderInit): number {
  if (!init.running) return init.entries.length;
  return Math.max(1, init.entries.length - Math.max(0, init.turnIndex));
}

/**
 * Put the entries in the order `order` (entry ids, a permutation of the current list).
 * Returns an error message, or null when applied.
 */
export function reorderInitiative(init: InitOrderInit, order: string[]): string | null {
  const byId = new Map(init.entries.map((e) => [e.id, e]));
  if (order.length !== init.entries.length || new Set(order).size !== order.length || order.some((id) => !byId.has(id))) {
    return 'Thứ tự initiative không khớp danh sách hiện tại (có người vừa thêm / xoá lượt?)';
  }
  const next = order.map((id) => byId.get(id)!);
  // one that already went this round and is pulled to the front gets one more turn in it
  if (init.running && next[0]?.hasGone) init.turnIndex = Math.max(0, init.turnIndex - 1);
  applyOrder(init, next);
  init.manual = true;
  return null;
}

/**
 * Before combat: put one entry (new or re-rolled) in the list. The list is sorted by initiative, unless
 * the DM ordered it by hand: then the others keep their places and only this one is slotted at its count.
 */
export function placeInitiativeEntry(init: InitOrderInit, entry: InitiativeEntry): void {
  const rest = init.entries.filter((e) => e.id !== entry.id);
  if (!init.manual) {
    init.entries = sortInitiative([...rest, entry]);
    return;
  }
  // behind everybody with an equal or higher count, wherever the DM put them: it never jumps a queue
  let at = 0;
  rest.forEach((e, i) => {
    if (compareInitiative(entry, e) >= 0) at = i + 1;
  });
  rest.splice(at, 0, entry);
  init.entries = rest;
}

/**
 * Shuffle the order. In combat the active entry stays, the ones still to act this round are
 * shuffled among themselves, and so are the ones that already went (nobody gains or loses a turn).
 */
export function shuffleInitiative(init: InitOrderInit, random: () => number = Math.random): void {
  const e = init.entries;
  if (e.length < 2) return;
  init.manual = true;
  if (!init.running) {
    applyOrder(init, shuffled(e, random));
    return;
  }
  const k = initThisRoundCount(init);
  applyOrder(init, [e[0], ...shuffled(e.slice(1, k), random), ...shuffled(e.slice(k), random)]);
}

function applyOrder(init: InitOrderInit, next: InitiativeEntry[]): void {
  init.entries = next;
  if (!init.running) return;
  const k = initThisRoundCount(init);
  next.forEach((e, i) => {
    e.hasGone = i >= k;
    e.isActive = i === 0;
  });
}

function shuffled<T>(xs: T[], random: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
