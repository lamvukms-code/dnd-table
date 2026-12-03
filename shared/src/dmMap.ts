/**
 * The DM's labelled copy of a map. Map packs ship a players' image and a DM image side by side —
 * "<name>.webp" and "<name>_gm.webp" (or "_marked") — with the same size and grid. The DM's board
 * shows the labelled one (`BattleMap.dmBackgroundUrl`); players only ever get the plain one.
 */

const DM_SUFFIX = /_(gm|marked)(\.[a-z0-9]+)$/i;

/** Is this file / URL the DM's labelled copy of a map? */
export const isDmMapFile = (file: string): boolean => DM_SUFFIX.test(file.split('?')[0]);

/** The players' file a DM copy belongs to ("x_gm.webp" → "x.webp"). */
export const playerMapFileOf = (file: string): string => file.replace(DM_SUFFIX, '$2');

/** Where a DM copy of this players' map would be, in the order to try. */
export function dmMapCandidates(file: string): string[] {
  if (isDmMapFile(file)) return [];
  const m = /^(.*?)(\.[a-z0-9]+)$/i.exec(file);
  return m ? [`${m[1]}_gm${m[2]}`, `${m[1]}_marked${m[2]}`] : [];
}

/**
 * Pick the players' and the DM's image for a chosen map, given the files that exist. Choosing either
 * one of a pair gives the same result; a lone DM image is used as is for everyone (there is nothing
 * else to show players), with no separate DM copy.
 */
export function pairMapFiles(chosen: string, files: Iterable<string>): { player: string; dm?: string } {
  const have = new Set(files);
  if (isDmMapFile(chosen)) {
    const player = playerMapFileOf(chosen);
    return have.has(player) ? { player, dm: chosen } : { player: chosen };
  }
  const dm = dmMapCandidates(chosen).find((f) => have.has(f));
  return dm ? { player: chosen, dm } : { player: chosen };
}
