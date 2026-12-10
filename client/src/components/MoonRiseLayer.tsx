import { memo, useEffect, useRef, useState } from 'react';
import { useStore } from '../store.js';
import { moonByKey, type MoonDef } from '../moons.js';

/** How long the rise / set plays (ms); kept in step with the CSS keyframes. */
const RISE_MS = 7000;
const SET_MS = 4500;
/** A moon raised longer ago than this doesn't replay (someone joining or reloading mid-night). */
const FRESH_MS = 30_000;

type Show = { kind: 'rise' | 'set'; moon: MoonDef; id: number };

/**
 * The moon rising over the board (and sinking when it sets): the moon's painting climbs out of a dark
 * horizon with its name, then fades. Lives inside the battle map, so every player's table and the DM's
 * recording window (which shows the same map) play it. Also tints the map with the moon's colour while
 * it is up. Pointer events pass through: play goes on underneath.
 *
 * `slot` 2 is the second moon (two outer gods at war): it rises beside the first and doesn't tint.
 */
function MoonRiseLayerImpl({ slot = 1 }: { slot?: 1 | 2 }) {
  const sky = useStore((s) => (slot === 2 ? s.room?.moon2 : s.room?.moon) ?? null);
  const other = useStore((s) => (slot === 2 ? s.room?.moon : s.room?.moon2)?.key ?? null);
  const moon = moonByKey(sky?.key);
  const [show, setShow] = useState<Show | null>(null);
  const prev = useRef<{ key: string | null; first: boolean; other: string | null }>({ key: null, first: true, other: null });

  // Tint the map with the moon's colour while it is up (here so the recording window gets it too).
  useEffect(() => {
    if (slot === 2) return;
    const root = document.documentElement;
    if (moon?.tint) {
      root.style.setProperty('--moon-tint', moon.tint);
      root.classList.add('moon-up');
    } else {
      root.style.removeProperty('--moon-tint');
      root.classList.remove('moon-up');
    }
  }, [moon?.tint, slot]);

  useEffect(() => {
    const was = prev.current;
    const key = sky?.key ?? null;
    prev.current = { key, first: false, other };
    if (key === was.key) return;
    // the moon only changed slots (the main one set, the second took its place): the old one sets,
    // the one moving over doesn't rise again
    if (key && key === was.other) {
      const gone = moonByKey(was.key);
      if (gone && !was.first) setShow({ kind: 'set', moon: gone, id: Date.now() });
      return;
    }
    if (!key && was.key && was.key === other) return;
    const fresh = !!sky?.since && Date.now() - sky.since < FRESH_MS;
    if (moon && (!was.first || fresh)) setShow({ kind: 'rise', moon, id: Date.now() });
    else if (!moon && !was.first && was.key) {
      const gone = moonByKey(was.key);
      if (gone) setShow({ kind: 'set', moon: gone, id: Date.now() });
    }
  }, [sky?.key, sky?.since, moon, other]);

  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => setShow(null), show.kind === 'rise' ? RISE_MS : SET_MS);
    return () => window.clearTimeout(t);
  }, [show]);

  if (!show) return null;
  const art = show.moon.rise ?? show.moon.image;
  return (
    <div
      key={show.id}
      className={`moonrise ${show.kind}${slot === 2 ? ' slot2' : ''}`}
      style={{ ['--moon' as string]: show.moon.tint ?? '#c9b27a' }}
      aria-live="polite"
      data-moon={show.moon.key}
    >
      <div className="moonrise-sky" />
      <div className="moonrise-disc">{art && <img src={art} alt="" draggable={false} />}</div>
      <div className="moonrise-horizon" />
      <div className="moonrise-title">
        <span>{show.moon.name}</span>
        <small>{show.kind === 'rise' ? 'đã mọc' : 'đã lặn'}</small>
      </div>
    </div>
  );
}

export const MoonRiseLayer = memo(MoonRiseLayerImpl);
