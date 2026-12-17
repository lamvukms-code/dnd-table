import { useEffect, useRef } from 'react';
import { naturalD20, type RollLogEntry } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { nativeDiceEnabled, natMomentsEnabled, setLanding } from '../dice3d/hold.js';
import { loadSkins, resolveSkin } from '../dice3d/skins.js';
import type { DieSpec } from '../dice3d/stage.js';

/**
 * Native 3D dice: every new roll in the log (the server's result) is thrown over the map for everyone
 * who can see that roll, landing on its real numbers. Renders nothing itself — the 3D stage is a
 * canvas over the map, loaded (with three.js) only once dice are first needed. When the table uses
 * dddice, dddice draws the dice instead. Damage dice follow the d20 that hit: they fly once it rests.
 * Mounted before the effects layer so the hit / spell effects wait for the dice to land.
 */
type Stage = typeof import('../dice3d/stage.js');
let stage: Stage | null = null;
let loading: Promise<Stage> | null = null;
function loadStage(): Promise<Stage> {
  loading ??= import('../dice3d/stage.js').then((m) => (stage = m));
  return loading;
}

/** Pause between the d20 showing its number and the damage dice flying (s). */
const BEAT = 0.6;
/** After a natural 20 the damage waits for the celebration's slam to be over. */
const NAT20_BEAT = 1.3;

function diceOf(entry: RollLogEntry): DieSpec[] {
  if (entry.result?.thrown) return entry.result.thrown;
  const out: DieSpec[] = [];
  for (const t of entry.result?.terms ?? []) {
    if (t.kind !== 'dice') continue;
    for (const r of t.rolls ?? []) out.push({ sides: r.sides, value: r.value, dropped: !r.kept });
  }
  return out;
}

export function DiceLayer() {
  const log = useStore((s) => s.room?.rollLog);
  const participants = useStore((s) => s.room?.participants);
  const dddice = useStore((s) => s.dddiceActive());
  const moonKey = useStore((s) => s.room?.moon?.key);
  const seen = useRef<Set<string> | null>(null);
  /** When the last d20 comes to rest (performance.now ms). */
  const d20Rests = useRef(0);
  /** Area spells roll damage once for everyone: aoe id → when those dice rest. */
  const areas = useRef(new Map<string, number>());

  // warm the 3D code up front so the first roll isn't late
  useEffect(() => {
    if (nativeDiceEnabled() && !dddice) {
      void loadStage();
      void loadSkins();
    }
  }, [dddice]);

  useEffect(() => {
    if (!log) return;
    if (!seen.current) {
      seen.current = new Set(log.map((l) => l.id));
      return;
    }
    const fresh = log.filter((l) => !seen.current!.has(l.id));
    for (const l of fresh) seen.current.add(l.id);
    if (seen.current.size > 400) seen.current = new Set(log.map((l) => l.id));
    if (dddice || !nativeDiceEnabled()) return;
    for (const entry of fresh) {
      if (Date.now() - entry.ts > 8000) continue;
      const dice = diceOf(entry);
      if (!dice.length) continue;
      const color = participants?.find((p) => p.id === entry.actorId)?.color ?? '#8a6a3a';
      const skin = resolveSkin(moonKey); // this browser's skin choice (e.g. the moon in the sky)
      const aoe = entry.damage ? entry.fx?.aoe : undefined;
      const go = (m: Stage) => {
        const shared = aoe ? areas.current.get(aoe) : undefined;
        if (shared != null) return setLanding(entry.id, Math.max(0, (shared - performance.now()) / 1000));
        const wait = entry.result.thrown ? (d20Rests.current - performance.now()) / 1000 + BEAT : 0;
        const lands = m.throwDice(dice, color, skin, wait > 0 ? wait : 0);
        if (!lands) return;
        setLanding(entry.id, lands);
        const at = performance.now() + lands * 1000;
        if (dice.some((d) => d.sides === 20) && !entry.result.thrown) d20Rests.current = at + (natMomentsEnabled() && naturalD20(entry) === 20 ? (NAT20_BEAT - BEAT) * 1000 : 0);
        if (aoe) {
          if (areas.current.size > 20) areas.current.clear();
          areas.current.set(aoe, at);
        }
      };
      if (stage) go(stage);
      else void loadStage().then(go);
    }
  }, [log, dddice, participants, moonKey]);

  return null;
}
