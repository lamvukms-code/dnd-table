import { useSyncExternalStore } from 'react';
import { useMediaQuery } from './useMediaQuery.js';

/**
 * Where the token inspector (a monster's stat block) sits: along the bottom of the map — the band
 * that is otherwise empty, so the left panel (scenario / lookup), the map and the sheet keep their
 * width — or as the older column on the right. Remembered per viewer; bottom only on wide screens.
 */
export type InspectorDock = 'bottom' | 'right';
const KEY = 'dnd.inspectorDock';
const listeners = new Set<() => void>();
let current: InspectorDock = (() => {
  try {
    return localStorage.getItem(KEY) === 'right' ? 'right' : 'bottom';
  } catch {
    return 'bottom';
  }
})();

export function setInspectorDock(d: InspectorDock): void {
  current = d;
  try {
    localStorage.setItem(KEY, d);
  } catch {
    /* storage blocked */
  }
  listeners.forEach((f) => f());
}

/** The effective dock: the chosen one on screens ≥1200px wide, else always the right-hand column. */
export function useInspectorDock(): InspectorDock {
  const chosen = useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => current,
  );
  const roomy = useMediaQuery('(min-width: 1200px)');
  return roomy ? chosen : 'right';
}

/** The chosen dock regardless of screen width (for the toggle button). */
export function chosenInspectorDock(): InspectorDock {
  return current;
}
