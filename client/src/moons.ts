/**
 * Setting moons (e.g. a campaign's "Eldritch Moons") live in a git-ignored local file built from
 * purchased content: client/src/data/moons.local.json. The repo ships none — without the file the
 * moon tracker simply doesn't show.
 */
export interface MoonEffect {
  text: string;
  sub?: string[];
  /** DM-only line (campaign secrets). */
  dm?: boolean;
}
export interface MoonDef {
  key: string;
  name: string;
  pages?: string;
  /** d100 range on the random-moon table. */
  d100?: [number, number];
  short?: string;
  tagline?: string;
  /** Accent colour (chip border, map tint). */
  tint?: string;
  image?: string;
  /** Art for the moon-rise animation over the board (a square crop, shown in a circle); else `image`. */
  rise?: string;
  effects: MoonEffect[];
}

const mods = import.meta.glob('./data/moons.local.json', { eager: true });
export const MOONS: MoonDef[] = Object.values(mods).flatMap((m) => {
  const a = (m as { default?: unknown }).default;
  return Array.isArray(a) ? (a as MoonDef[]) : [];
});

export const moonByKey = (key: string | undefined | null): MoonDef | undefined =>
  key ? MOONS.find((m) => m.key === key) : undefined;

/** True when the moon data carries a d100 table; else moons are picked uniformly. */
export const hasMoonTable = (): boolean => MOONS.some((m) => m.d100);

/**
 * Roll for a moon: d100 on the table when the data has one, else a uniform dN over the moons not in
 * `exclude` (keys already in the sky). `die` says what was rolled.
 */
export function rollMoon(exclude: string[] = []): { roll: number; die: number; moon: MoonDef } | null {
  const pool = MOONS.filter((m) => !exclude.includes(m.key));
  if (!pool.length) return null;
  if (hasMoonTable()) {
    const roll = 1 + Math.floor(Math.random() * 100);
    const hit = pool.find((m) => m.d100 && roll >= m.d100[0] && roll <= m.d100[1]);
    if (hit) return { roll, die: 100, moon: hit };
  }
  const roll = 1 + Math.floor(Math.random() * pool.length);
  return { roll, die: pool.length, moon: pool[roll - 1] };
}
