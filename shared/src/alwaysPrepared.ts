import { findCantrip, spellFromCantrip } from './cantrips.js';
import { derivedClassFeatures, derivedSubclassFeatures, type SubclassFeatureDef } from './classFeatures.js';
import { classLevelOf } from './rules.js';
import type { CharacterSheet, Spell } from './types.js';

/**
 * Spells a class / subclass keeps always prepared: Divine Smite (Paladin 2+) and the oath / domain
 * spells a subclass feature lists by class level. They're added to the sheet's spell list with
 * `alwaysPrepared` set (so they don't count against the prepared limit) and removed again when the
 * feature no longer grants them.
 */

const norm = (s: string) => s.trim().toLowerCase();

/** `level`: the spell's level when the app has no definition for it — oath / domain tables list one
 *  spell level per row (1st row = 1st-level spells). */
export function alwaysPreparedGrants(sheet: CharacterSheet, defs: SubclassFeatureDef[]): { name: string; source: string; level: number }[] {
  const out: { name: string; source: string; level: number }[] = [];
  if (classLevelOf(sheet, 'paladin') >= 2) out.push({ name: 'Divine Smite', source: 'Paladin', level: 1 });
  for (const f of derivedClassFeatures(sheet)) for (const name of f.freeCastSpells ?? []) out.push({ name, source: f.name, level: 1 });
  for (const f of derivedSubclassFeatures(sheet, defs)) {
    if (!f.alwaysPrepared) continue;
    const lvl = classLevelOf(sheet, f.class);
    const rows = Object.entries(f.alwaysPrepared).sort((a, b) => Number(a[0]) - Number(b[0]));
    rows.forEach(([at, names], i) => {
      if (Number(at) <= lvl) for (const name of names) out.push({ name, source: f.subclass ?? f.name, level: i + 1 });
    });
  }
  const seen = new Set<string>();
  return out.filter((g) => !seen.has(norm(g.name)) && seen.add(norm(g.name)));
}

/** Bring the sheet's spell list in line with its always-prepared grants. Same object when nothing changes.
 *  `makeId` gives new spell ids. */
export function syncAlwaysPrepared(
  sheet: CharacterSheet,
  defs: SubclassFeatureDef[],
  makeId: () => string,
): CharacterSheet {
  const grants = alwaysPreparedGrants(sheet, defs);
  const want = new Map(grants.map((g) => [norm(g.name), g.source]));
  let changed = false;
  const spells: Spell[] = [];
  for (const sp of sheet.spells ?? []) {
    const src = want.get(norm(sp.name));
    if (sp.alwaysPrepared && src == null) {
      changed = true; // the feature no longer grants it
      continue;
    }
    if (src != null && (sp.alwaysPrepared !== src || !sp.prepared)) {
      changed = true; // a spell the player added by hand: now it's the feature's
      spells.push({ ...sp, alwaysPrepared: src, prepared: true });
    } else spells.push(sp);
    want.delete(norm(sp.name));
  }
  for (const [key, source] of want) {
    const g = grants.find((x) => norm(x.name) === key)!;
    const name = g.name;
    const def = findCantrip(name);
    const base: Spell = def
      ? spellFromCantrip(def, sheet, makeId())
      : { id: makeId(), name, level: g.level, castKind: 'utility', concentration: false, prepared: true };
    spells.push({ ...base, prepared: true, alwaysPrepared: source });
    changed = true;
  }
  return changed ? { ...sheet, spells } : sheet;
}
