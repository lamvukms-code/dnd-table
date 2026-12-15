import { useEffect, useRef, useState } from 'react';
import type { RollLogEntry } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { landingIn } from '../dice3d/hold.js';

/** How long a result stays on the recording (ms), and how many at once. */
const SHOW_MS = 8000;
const MAX = 4;

const verdict = (e: RollLogEntry) => (e.attack ? (e.attack.crit ? 'CHÍ MẠNG' : e.attack.hit ? 'TRÚNG' : 'TRƯỢT') : '');

/** The dice of a roll as "14, (3) +5" (dropped dice in brackets), like the roll log. */
function diceText(e: RollLogEntry): string {
  return e.result.terms
    .map((t) =>
      t.kind === 'flat' ? `${t.sign < 0 ? '−' : '+'}${t.subtotal}` : (t.rolls ?? []).map((r) => (r.kept ? r.value : `(${r.value})`)).join(', '),
    )
    .join(' ');
}

/**
 * The recording window's roll results (top right, under the initiative bar): who rolled what, the
 * dice and the total, hit / miss and damage — the 3D dice show the throw, this keeps the numbers on
 * screen long enough for a viewer. Only rolls made while the window is open; private rolls never
 * reach this (player) view.
 */
export function StreamRolls() {
  const log = useStore((s) => s.room?.rollLog);
  const participants = useStore((s) => s.room?.participants);
  const seen = useRef<Set<string> | null>(null);
  const [shown, setShown] = useState<{ e: RollLogEntry; at: number }[]>([]);

  useEffect(() => {
    if (!log) return;
    if (!seen.current) {
      seen.current = new Set(log.map((l) => l.id));
      return;
    }
    const fresh = log.filter((l) => !seen.current!.has(l.id));
    if (!fresh.length) return;
    for (const l of fresh) seen.current.add(l.id);
    for (const e of fresh) {
      if (Date.now() - e.ts >= 15_000) continue;
      // the card comes up when the roll's 3D dice show their number, not before
      window.setTimeout(() => {
        const now = Date.now();
        setShown((old) => [...old.filter((x) => now - x.at < SHOW_MS), { e, at: now }].slice(-MAX));
      }, landingIn(e.id) * 1000);
    }
  }, [log]);

  useEffect(() => {
    if (!shown.length) return;
    const next = Math.min(...shown.map((x) => x.at + SHOW_MS)) - Date.now();
    const t = window.setTimeout(() => setShown((old) => old.filter((x) => Date.now() - x.at < SHOW_MS)), Math.max(50, next));
    return () => window.clearTimeout(t);
  }, [shown]);

  if (!shown.length) return null;
  return (
    <div className="stream-rolls">
      {shown.map(({ e }) => {
        const color = participants?.find((p) => p.id === e.actorId)?.color;
        const rolled = !!e.result.notation || !!e.result.total;
        const v = verdict(e);
        return (
          <div key={e.id} className={`stream-roll ${e.attack ? (e.attack.hit ? 'hit' : 'miss') : e.damage ? 'hit' : ''}`}>
            <div className="sr-head">
              <span className="sr-actor" style={color ? { color } : undefined}>
                {e.actorName}
              </span>
              <span className="sr-label">{e.label}</span>
            </div>
            {rolled && (
              <div className="sr-body">
                <span className="sr-dice">{diceText(e)}</span>
                <span className="sr-eq">=</span>
                <strong className="sr-total">{e.result.total}</strong>
                {e.result.d20?.isCrit && <span className="sr-crit">20 tự nhiên</span>}
                {e.result.d20?.isFumble && <span className="sr-fumble">1 tự nhiên</span>}
              </div>
            )}
            {e.attack && (
              <div className="sr-out">
                → {e.attack.targetName}
                {typeof e.attack.targetAc === 'number' ? ` (AC ${e.attack.targetAc})` : ''}: <strong>{v}</strong>
              </div>
            )}
            {e.damage && (
              <div className="sr-out">
                → {e.damage.targetName}: <strong>−{e.damage.amount} HP</strong>
                {e.damage.damageType ? ` · ${e.damage.damageType}` : ''}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
