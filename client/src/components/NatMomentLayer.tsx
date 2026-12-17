import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { natMoment, type NatMoment } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { landingIn, natMomentsEnabled } from '../dice3d/hold.js';
import { natMomentSound } from '../cineSound.js';

/** How long one moment stays up. */
const SHOW_MS = 2400;

/**
 * A natural 20 or a natural 1 stops the table for two seconds: the 20 slams down in a burst of light,
 * the 1 drops like a brick and breaks in two. Shown to everyone who can see the roll, once its 3D dice
 * rest (so it never spoils the number). It blocks nothing. Several at once (a group's saves): one
 * plays and at most one more waits. Mounted after the dice layer, which sets the landing times.
 */
function NatMomentLayerImpl() {
  const log = useStore((s) => s.room?.rollLog);
  const seen = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<(NatMoment & { quiet?: boolean })[]>([]);

  useEffect(() => {
    if (!log) return;
    if (!seen.current) {
      seen.current = new Set(log.map((l) => l.id));
      return;
    }
    const fresh = log.filter((l) => !seen.current!.has(l.id));
    if (!fresh.length) return;
    for (const l of fresh) seen.current.add(l.id);
    if (seen.current.size > 400) seen.current = new Set(log.map((l) => l.id));
    if (!natMomentsEnabled()) return;
    const room = useStore.getState().room;
    for (const entry of fresh) {
      if (Date.now() - entry.ts > 8000) continue;
      const m = natMoment(entry, { tokens: room?.tokens ?? [], sheets: room?.sheets ?? [] });
      if (!m) continue;
      // a DM-only roll stays quiet: the players may hear the DM's speakers
      const item = { ...m, quiet: entry.private };
      window.setTimeout(() => setQueue((q) => (q.length >= 2 ? q : [...q, item])), landingIn(entry.id) * 1000);
    }
  }, [log]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    if (!current.quiet) natMomentSound(current.mood);
    const t = window.setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [current]);

  if (!current) return null;
  return createPortal(<Show key={current.id} m={current} />, document.body);
}

function Die({ n }: { n: number }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <polygon className="face dark" points="50,3 92,27 92,73 50,97 8,73 8,27" />
      <polygon className="face mid" points="50,3 92,27 76,66 50,22" />
      <polygon className="face mid" points="50,3 8,27 24,66 50,22" />
      <polygon className="face dark" points="92,27 92,73 76,66" />
      <polygon className="face dark" points="8,27 8,73 24,66" />
      <polygon className="face mid" points="24,66 76,66 50,97" />
      <polygon className="face" points="50,22 76,66 24,66" />
      <text x="50" y="60">{n}</text>
    </svg>
  );
}

function Show({ m }: { m: NatMoment }) {
  const big = m.natural === 20;
  const bits = useMemo(
    () =>
      Array.from({ length: big ? 26 : 8 }, (_, i) => {
        const a = big ? Math.random() * Math.PI * 2 : 0;
        const r = 18 + Math.random() * 30;
        return big
          ? { k: i, x: `${(Math.cos(a) * r).toFixed(1)}vmin`, y: `${(Math.sin(a) * r).toFixed(1)}vmin` }
          : { k: i, x: `${(i - 3.5) * 5}vmin`, y: `${-Math.round(Math.random() * 5)}vmin` };
      }),
    [big],
  );
  const pos = (b: { x: string; y: string }) => ({ ['--x' as string]: b.x, ['--y' as string]: b.y });
  return (
    <div className={`nat n${m.natural} ${m.mood}`} style={{ ['--nat-ms' as string]: `${SHOW_MS}ms` }} role="status">
      <div className="nat-stage">
        {big && (
          <>
            <div className="nat-rays" />
            <div className="nat-wave" />
            <div className="nat-wave" />
            {bits.map((b) => (
              <span key={b.k} className="nat-spark" style={pos(b)} />
            ))}
          </>
        )}
        <div className="nat-die">
          {big || m.mood === 'grave' ? (
            <Die n={m.natural} />
          ) : (
            <>
              <div className="nat-half l">
                <Die n={1} />
              </div>
              <div className="nat-half r">
                <Die n={1} />
              </div>
            </>
          )}
        </div>
        {!big && m.mood !== 'grave' && bits.map((b) => <span key={b.k} className="nat-dust" style={pos(b)} />)}
      </div>
      <div className="nat-text">
        <div className="nat-line">{m.line}</div>
        <div className="nat-who">
          {[m.who, m.what].filter(Boolean).join(' · ')}
          {m.who || m.what ? ' · ' : ''}
          {m.natural} tự nhiên
        </div>
      </div>
    </div>
  );
}

export const NatMomentLayer = memo(NatMomentLayerImpl);
