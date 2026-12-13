import type { CharacterSheet } from './types.js';
import { derivedSubclassFeatures, subclassUsesMax, type SubclassFeatureDef } from './classFeatures.js';
import { registeredFeatureDefs } from './featurePassives.js';

/**
 * Feature counters: a stack a feature builds during a fight (`SubclassFeatureDef.counter`), kept in
 * `sheet.featureCounters[featureId]`. Passives can switch on at a threshold (`whileCounter`).
 */

/** The sheet's features that keep a counter. */
export function counterFeatures(sheet: CharacterSheet, defs: SubclassFeatureDef[] = registeredFeatureDefs()): SubclassFeatureDef[] {
  return defs.length ? derivedSubclassFeatures(sheet, defs).filter((f) => f.counter) : [];
}

export function counterMax(f: SubclassFeatureDef, sheet: CharacterSheet): number {
  return f.counter ? Math.max(0, subclassUsesMax(f.counter.max, sheet)) : 0;
}

export function counterValue(sheet: CharacterSheet, id: string): number {
  return sheet.featureCounters?.[id] ?? 0;
}

/** Counter values when a Rage starts (`raging` true) or ends: rage counters start over / drop to 0. */
export function countersOnRage(sheet: CharacterSheet, raging: boolean, defs?: SubclassFeatureDef[]): Partial<CharacterSheet> | null {
  const rage = counterFeatures(sheet, defs).filter((f) => f.counter!.rage);
  if (!rage.length) return null;
  const next = { ...(sheet.featureCounters ?? {}) };
  for (const f of rage) next[f.id] = raging ? Math.min(counterMax(f, sheet), f.counter!.rageStart ?? 1) : 0;
  return { featureCounters: next, featureCounterMarks: undefined };
}

/**
 * +1 on the counters that grow from `source` (an attack the character made, damage it took), at most once
 * per turn each: `turnKey` names the current turn (undefined = out of combat, no limit). Rage counters grow
 * only while raging. Returns the patch and what grew, or null when nothing changes.
 */
export function bumpCounters(
  sheet: CharacterSheet,
  source: 'attack' | 'damage',
  turnKey: string | undefined,
  defs?: SubclassFeatureDef[],
): { patch: Partial<CharacterSheet>; grown: { label: string; value: number; max: number }[] } | null {
  const counters = { ...(sheet.featureCounters ?? {}) };
  const marks = { ...(sheet.featureCounterMarks ?? {}) };
  const grown: { label: string; value: number; max: number }[] = [];
  for (const f of counterFeatures(sheet, defs)) {
    const c = f.counter!;
    if (source === 'attack' ? !c.onAttack : !c.onDamage) continue;
    if (c.rage && !sheet.raging) continue;
    const mark = `${f.id}:${source}`;
    if (turnKey && marks[mark] === turnKey) continue;
    const max = counterMax(f, sheet);
    const cur = counters[f.id] ?? 0;
    if (turnKey) marks[mark] = turnKey;
    if (cur >= max) continue;
    counters[f.id] = cur + 1;
    grown.push({ label: c.label, value: cur + 1, max });
  }
  if (!grown.length && JSON.stringify(marks) === JSON.stringify(sheet.featureCounterMarks ?? {})) return null;
  return { patch: { featureCounters: counters, featureCounterMarks: marks }, grown };
}
