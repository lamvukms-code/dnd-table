import type { Element } from './sfx.js';

/**
 * Flipbooks (6 x 4 frames, transparent WebP) for the element burst of a hit, baked from
 * Eteru-ThreeJS-VFX by scripts/bake-vfx.mjs. Loaded once the map is idle; until a sheet is
 * decoded, VfxLayer draws the plain CSS burst instead.
 */
export type VfxSheet = Element | 'heal';

const URLS = import.meta.glob<string>('./assets/vfx/*.webp', { eager: true, query: '?url', import: 'default' });
const ready = new Map<string, HTMLImageElement>();
let started = false;

export function preloadVfxSheets(): void {
  if (started) return;
  started = true;
  const load = async () => {
    // one at a time, so the map and tokens keep the connection
    for (const [path, url] of Object.entries(URLS)) {
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
        ready.set(path.slice(path.lastIndexOf('/') + 1, -5), img);
      } catch {
        // missing or broken sheet: the CSS burst stays
      }
    }
  };
  window.setTimeout(() => void load(), 3000);
}

/** The sheet's URL when it can be shown right now. */
export function vfxSheet(name: VfxSheet): string | undefined {
  return ready.get(name)?.src;
}
