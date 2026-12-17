import { useEffect, useState } from 'react';

/**
 * Optional local pages (campaign content the DM keeps outside the repo, served from
 * client/public/campaign/): the character builder and the play guide. The repo never ships them, so
 * the app only shows their buttons when the page is actually there. The SPA fallback answers every
 * unknown path with index.html, so a plain 200 proves nothing: the page must carry
 * <meta name="dndtable-page" content="character-builder"> (or "play-guide").
 */
export const CHARACTER_BUILDER_URL = '/campaign/tao-nhan-vat.html';
export const PLAY_GUIDE_URL = '/campaign/huong-dan-choi.html';

const probes = new Map<string, Promise<boolean>>();
function pageExists(url: string, kind: string): Promise<boolean> {
  let probe = probes.get(url);
  if (!probe) {
    probe = fetch(url, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => new RegExp(`name=["']dndtable-page["'][^>]*content=["']${kind}["']`).test(t))
      .catch(() => false);
    probes.set(url, probe);
  }
  return probe;
}

function useLocalPage(url: string, kind: string): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let alive = true;
    void pageExists(url, kind).then((v) => alive && setOk(v));
    return () => {
      alive = false;
    };
  }, [url, kind]);
  return ok;
}

/** true once the builder page is confirmed to exist on this server. */
export const useCharacterBuilder = (): boolean => useLocalPage(CHARACTER_BUILDER_URL, 'character-builder');
/** true once the play guide is confirmed to exist on this server. */
export const usePlayGuide = (): boolean => useLocalPage(PLAY_GUIDE_URL, 'play-guide');

export function openCharacterBuilder(): void {
  window.open(CHARACTER_BUILDER_URL, '_blank', 'noopener');
}

export function openPlayGuide(): void {
  window.open(PLAY_GUIDE_URL, '_blank', 'noopener');
}
