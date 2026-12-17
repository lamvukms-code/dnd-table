import { useSyncExternalStore } from 'react';
import { NPC_CARDS_FILE, parseNpcCards, type NpcCard } from '@dnd-table/shared';
import { storedCredentials } from './store.js';

/**
 * The DM's cheat-sheet cards: loaded from the scenario folder (DM-only endpoint), opened as floating
 * cards from a token's right-click menu, a name in the scenario, or the finder (Ctrl+K).
 * <DmCardHost/> draws them.
 */
export interface OpenCard {
  id: string;
  x: number;
  y: number;
}
export interface ScenarioJump {
  chapter: string;
  headingIndex: number;
  n: number;
}
interface State {
  cards: NpcCard[];
  /** null = not asked yet */
  status: 'loading' | 'ready' | 'missing' | null;
  open: OpenCard[];
  finder: boolean;
  jump: ScenarioJump | null;
}
let state: State = { cards: [], status: null, open: [], finder: false, jump: null };
const subs = new Set<() => void>();
function set(p: Partial<State>) {
  state = { ...state, ...p };
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useDmCards = (): State => useSyncExternalStore(subscribe, () => state);

export function dmHeaders(): Record<string, string> {
  const c = storedCredentials();
  return { 'x-participant-id': c.participantId ?? '', 'x-participant-secret': c.secret ?? '' };
}

let chapters: Promise<{ id: string; title: string; text: string }[]> | null = null;

export async function loadDmCards(): Promise<void> {
  set({ status: 'loading' });
  chapters = null;
  try {
    const r = await fetch(`/scenario/${NPC_CARDS_FILE}`, { headers: dmHeaders() });
    const cards = r.ok ? parseNpcCards(await r.text()) : [];
    set({ cards, status: cards.length ? 'ready' : 'missing' });
  } catch {
    set({ status: state.cards.length ? 'ready' : 'missing' });
  }
}

/** Every chapter's text, fetched once (and again after ⟳), for "where is this NPC named". */
export function scenarioTexts(): Promise<{ id: string; title: string; text: string }[]> {
  chapters ??= (async () => {
    const r = await fetch('/scenario', { headers: dmHeaders() });
    if (!r.ok) throw new Error(`scenario ${r.status}`);
    const { files } = (await r.json()) as { files: { id: string; title: string }[] };
    return Promise.all(
      files
        .filter((f) => f.id !== NPC_CARDS_FILE)
        .map(async (f) => {
          const t = await fetch(`/scenario/${encodeURIComponent(f.id)}`, { headers: dmHeaders() });
          return { ...f, text: t.ok ? await t.text() : '' };
        }),
    );
  })().catch((e: unknown) => {
    chapters = null; // try again next time
    throw e;
  });
  return chapters;
}

const MAX_OPEN = 4;
const leftEdge = () => parseFloat(document.documentElement.style.getPropertyValue('--left-panel')) || 64;

/** Open a card next to a point, or beside the left panel; opening one that is already up brings it to the front. */
export function openDmCard(id: string, at?: { x: number; y: number }): void {
  const had = state.open.find((o) => o.id === id);
  const rest = state.open.filter((o) => o.id !== id);
  const step = rest.length * 28;
  const pos = had ?? { id, x: at ? at.x + 14 : leftEdge() + step, y: at ? at.y - 20 : 96 + step };
  set({ open: [...rest, pos].slice(-MAX_OPEN), finder: false });
}
export const closeDmCard = (id: string): void => set({ open: state.open.filter((o) => o.id !== id) });
export const closeTopDmCard = (): void => set({ open: state.open.slice(0, -1) });
export const moveDmCard = (id: string, x: number, y: number): void => set({ open: state.open.map((o) => (o.id === id ? { id, x, y } : o)) });
export const setDmFinder = (finder: boolean): void => set({ finder });
export function jumpToScenario(chapter: string, headingIndex: number): void {
  set({ jump: { chapter, headingIndex, n: (state.jump?.n ?? 0) + 1 } });
  // the scenario opens on the left: slide cards off it once it has published where it ends
  window.setTimeout(() => {
    const edge = leftEdge();
    if (state.open.some((o) => o.x < edge)) set({ open: state.open.map((o) => (o.x < edge ? { ...o, x: edge } : o)) });
  }, 600);
}
