import type { Initiative, InitiativeEntry } from './types.js';

/**
 * DM reordering of the initiative list (time-bending bosses, "you act next", delaying a turn…).
 *
 * While combat runs the list is in rotation order: `entries[0]` acts now and the round ends after
 * `n - turnIndex` more turns, so the entries at the back (`hasGone`) act next round. A reorder keeps
 * the active entry in front (its turn already started: start-of-turn effects ran) and re-derives who
 * still acts this round from the position: dropping an entry into the "this round" part gives it a
 * turn this round, pushing one past the divider moves it to next round.
 */
export type InitOrderInit = Pick<Initiative, 'entries' | 'running' | 'turnIndex'>;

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
  if (init.running && init.entries.length > 0 && next[0] !== init.entries[0]) {
    return 'Lượt đang diễn ra phải đứng đầu — kết thúc lượt trước rồi mới đổi';
  }
  applyOrder(init, next);
  return null;
}

/**
 * Shuffle the order. In combat the active entry stays, the ones still to act this round are
 * shuffled among themselves, and so are the ones that already went (nobody gains or loses a turn).
 */
export function shuffleInitiative(init: InitOrderInit, random: () => number = Math.random): void {
  const e = init.entries;
  if (e.length < 2) return;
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
