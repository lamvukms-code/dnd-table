/**
 * How long the native 3D dice still need to land — the map's sound / visual effects wait for it, so
 * the sword hits after the d20 shows its number. Kept apart from the 3D code so the effects layer can
 * read it without loading three.js.
 */
let busyUntil = 0;

export function holdFor(seconds: number): void {
  busyUntil = Math.max(busyUntil, performance.now() + seconds * 1000);
}

/** Seconds until the dice in flight come to rest (0 when none). */
export function diceHold(): number {
  return Math.max(0, (busyUntil - performance.now()) / 1000);
}

const landings = new Map<string, number>(); // roll id → when its dice rest (performance.now ms)

/** The dice of roll `id` come to rest in `seconds`. */
export function setLanding(id: string, seconds: number): void {
  if (landings.size > 200) landings.clear();
  landings.set(id, performance.now() + seconds * 1000);
}

/** Seconds until roll `id` shows its number (a roll with no dice of its own: until all dice rest). */
export function landingIn(id: string): number {
  const at = landings.get(id);
  return at == null ? diceHold() : Math.max(0, (at - performance.now()) / 1000);
}

const KEY = 'dnd-table.dice3d';
/** Native 3D dice on/off for this browser (default on; dddice, when the table uses it, takes over). */
export function nativeDiceEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}
export function setNativeDiceEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* storage blocked */
  }
}

const NAT_KEY = 'dnd-table.natMoments';
/** The natural 20 / natural 1 show on/off for this browser (default on). */
export function natMomentsEnabled(): boolean {
  try {
    return localStorage.getItem(NAT_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function setNatMomentsEnabled(on: boolean): void {
  try {
    localStorage.setItem(NAT_KEY, on ? 'on' : 'off');
  } catch {
    /* storage blocked */
  }
}
