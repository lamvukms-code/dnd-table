import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LevelUpFx } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { levelUpFanfare } from '../cineSound.js';

/** How long one celebration stays up. */
const SHOW_MS = 4800;
/** A level-up older than this (local clock) is not celebrated when first seen. */
const FRESH_MS = 60_000;

/**
 * A short celebration everyone at the table sees when a character levels up: a burst of golden
 * light, the character's portrait, the new level and the HP gained, with a fanfare. It never blocks
 * the table (no pointer events). Several level-ups in a row play one after another. What was already
 * in the room when this client joined or reloaded is not replayed.
 */
function LevelUpLayerImpl() {
  const fx = useStore((s) => s.room?.levelUpFx);
  const hasRoom = useStore((s) => !!s.room);
  const seen = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<LevelUpFx[]>([]);

  useEffect(() => {
    if (!hasRoom) return;
    const list = fx ?? [];
    if (!seen.current) {
      seen.current = new Set(list.map((f) => f.id));
      return;
    }
    const fresh = list.filter((f) => !seen.current!.has(f.id));
    if (!fresh.length) return;
    fresh.forEach((f) => seen.current!.add(f.id));
    const now = Date.now();
    const play = fresh.filter((f) => Math.abs(now - f.ts) < FRESH_MS);
    if (play.length) setQueue((q) => [...q, ...play]);
  }, [fx, hasRoom]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    levelUpFanfare();
    const t = window.setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [current]);

  if (!current) return null;
  return createPortal(<LevelUpShow key={current.id} fx={current} />, document.body);
}

function LevelUpShow({ fx }: { fx: LevelUpFx }) {
  const image = useStore((s) => {
    const sheet = s.room?.sheets.find((x) => x.id === fx.sheetId);
    const token = sheet?.tokenId ? s.room?.tokens.find((t) => t.id === sheet.tokenId) : undefined;
    return token?.imageUrl || sheet?.tokenLook?.imageUrl;
  });
  // sparks rising from the burst, fixed per show
  const sparks = useMemo(
    () => Array.from({ length: 22 }, (_, i) => ({ x: Math.round(Math.random() * 360 - 180), d: (Math.random() * 1.4).toFixed(2), s: (0.6 + Math.random() * 0.9).toFixed(2), k: i })),
    [],
  );
  return (
    <div className="lvup" style={{ ['--lvup-ms' as string]: `${SHOW_MS}ms` }} aria-live="polite">
      <div className="lvup-rays" />
      <div className="lvup-glow" />
      <div className="lvup-ring" />
      <div className="lvup-sparks">
        {sparks.map((p) => (
          <span key={p.k} style={{ ['--x' as string]: `${p.x}px`, ['--d' as string]: `${p.d}s`, ['--s' as string]: p.s }} />
        ))}
      </div>
      <div className="lvup-card">
        <div className="lvup-portrait">{image ? <img src={image} alt="" /> : <span>{fx.name.slice(0, 1).toUpperCase()}</span>}</div>
        <div className="lvup-kicker">⬆ Lên cấp!</div>
        <div className="lvup-name">{fx.name}</div>
        <div className="lvup-level">
          Cấp {fx.from} <b>→ {fx.to}</b>
          {fx.className ? ` · ${fx.className}` : ''}
        </div>
        <div className="lvup-hp">
          +{fx.hpGain} HP · tối đa {fx.maxHp}
        </div>
      </div>
    </div>
  );
}

export const LevelUpLayer = memo(LevelUpLayerImpl);
