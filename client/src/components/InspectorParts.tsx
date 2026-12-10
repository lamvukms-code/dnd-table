import type { ReactNode } from 'react';
import {
  ABILITIES,
  CONDITION_VI,
  DAMAGE_TYPE_VI,
  abilityMod,
  initiativeBonus,
  saveBonus,
  skillBonus,
  type CharacterSheet,
  type ConditionType,
  type DamageType,
  type Defenses,
  type Token,
} from '@dnd-table/shared';

/**
 * Pieces of the statblock-style token inspector (see the `.sbx` rules in statblock-card.css): the diamond
 * stat badges, the defences line and the player-character statblock.
 */

const fmtMod = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * The plaque frame: an eight-sided brass plate (cut corners), double rule, a rivet in each cut corner
 * and a small notch top and bottom. Drawn for a viewBox `w` units wide at the element's own aspect, so
 * a wider plaque gets more room in the middle and the rivets stay round.
 */
function DiamondFrame({ w }: { w: number }) {
  const c = 18; // corner cut
  const i = 6; // inner rule inset
  const oct = (o: number, cut: number) =>
    `M${o + cut} ${o} L${w - o - cut} ${o} L${w - o} ${o + cut} L${w - o} ${100 - o - cut} L${w - o - cut} ${100 - o} L${o + cut} ${100 - o} L${o} ${100 - o - cut} L${o} ${o + cut} Z`;
  const r = c * 0.42;
  return (
    <svg className="sbx-diamond-frame" viewBox={`0 0 ${w} 100`} preserveAspectRatio="none" aria-hidden>
      <path d={oct(2, c)} className="sbx-df-outer" />
      <path d={oct(2 + i, c - 2)} className="sbx-df-inner" />
      {[
        [r + 3, r + 3],
        [w - r - 3, r + 3],
        [r + 3, 100 - r - 3],
        [w - r - 3, 100 - r - 3],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={2.6} className="sbx-df-wedge" />
      ))}
      <path d={`M${w / 2 - 7} 2 L${w / 2} 9 L${w / 2 + 7} 2`} className="sbx-df-line" />
      <path d={`M${w / 2 - 7} 98 L${w / 2} 91 L${w / 2 + 7} 98`} className="sbx-df-line" />
    </svg>
  );
}

/**
 * A stat on a brass plaque: label above, value (or inputs) in the middle, an optional unit ("ft") as
 * small text under it. `width` in px.
 */
export function StatDiamond({
  label,
  title,
  children,
  unit,
  width = 76,
}: {
  label: string;
  title?: string;
  children: ReactNode;
  unit?: ReactNode;
  width?: number;
}) {
  const clear = Math.round(width - 22); // px left inside the cut corners
  return (
    <div className="sbx-diamond" title={title} style={{ width }}>
      <DiamondFrame w={(width * 120) / 84} />
      <span className="sbx-diamond-label">{label}</span>
      <span className="sbx-diamond-value" style={{ maxWidth: clear }}>
        <span className="sbx-diamond-main">{children}</span>
        {unit && <span className="sbx-diamond-unit">{unit}</span>}
      </span>
    </div>
  );
}

const typeVi = (t: string) => DAMAGE_TYPE_VI[t as DamageType] ?? t;

/** "Kháng: lửa, lạnh · Miễn: độc · Dễ tổn thương: radiant · Giảm 3" — null when there is nothing. */
export function DefenseLine({ defenses }: { defenses?: Defenses }) {
  if (!defenses) return null;
  const rows: [string, string][] = [];
  if (defenses.resistances.length) rows.push(['Kháng', defenses.resistances.map(typeVi).join(', ')]);
  if (defenses.immunities.length) rows.push(['Miễn', defenses.immunities.map(typeVi).join(', ')]);
  if (defenses.vulnerabilities.length) rows.push(['Dễ tổn thương', defenses.vulnerabilities.map(typeVi).join(', ')]);
  if (defenses.damageReduction) rows.push(['Giảm sát thương', String(defenses.damageReduction)]);
  if (defenses.critImmune) rows.push(['Chí mạng', 'tính như đòn thường']);
  for (const c of defenses.conditional ?? []) {
    const kind = c.kind === 'resist' ? 'Kháng' : c.kind === 'immune' ? 'Miễn' : 'Dễ tổn thương';
    rows.push([`${kind} (có điều kiện)`, c.text || c.types.map(typeVi).join(', ')]);
  }
  if (!rows.length) return null;
  return (
    <div className="sbx-lines">
      {rows.map(([k, v]) => (
        <div key={k + v}>
          <b>{k}</b> {v}
        </div>
      ))}
    </div>
  );
}

/** Conditions / effects on the token as small chips (the full editor lives in the status panel). */
export function EffectChips({ token, onOpen }: { token: Token; onOpen: () => void }) {
  const effects = token.effects ?? [];
  if (!effects.length && !token.concentration) return null;
  return (
    <div className="sbx-chips" onClick={onOpen} title="Bấm để mở Trạng thái">
      {token.concentration && <span className="sbx-chip conc">🧠 {token.concentration.name || 'Tập trung'}</span>}
      {effects.map((e) => (
        <span key={e.id} className="sbx-chip">
          {e.condition ? (CONDITION_VI[e.condition as ConditionType] ?? e.name) : e.name}
        </span>
      ))}
    </div>
  );
}

/** A player character in statblock form (from the linked sheet): abilities, saves, the numbers people ask for. */
export function PcStatblock({ sheet }: { sheet: CharacterSheet }) {
  const profSaves = new Set(sheet.saveProficiencies);
  const skills = [...new Set([...sheet.skillProficiencies, ...sheet.skillExpertise])];
  return (
    <div className="sbx-body">
      <div className="sbx-abilities">
        {ABILITIES.map((ab) => (
          <div key={ab} className={`sbx-ab ${profSaves.has(ab) ? 'prof' : ''}`} title={`${ab.toUpperCase()} save ${fmtMod(saveBonus(sheet, ab))}`}>
            <span className="sbx-ab-name">{ab.toUpperCase()}</span>
            <span className="sbx-ab-score">{sheet.abilities[ab]}</span>
            <span className="sbx-ab-mod">{fmtMod(abilityMod(sheet.abilities[ab]))}</span>
            <span className="sbx-ab-save">save {fmtMod(saveBonus(sheet, ab))}</span>
          </div>
        ))}
      </div>
      <div className="sbx-lines">
        <div>
          <b>Proficiency</b> {fmtMod(sheet.proficiencyBonus)} · <b>Initiative</b> {fmtMod(initiativeBonus(sheet))}
          {!sheet.className && <> · <b>Cấp</b> {sheet.level}</>}
        </div>
        <div>
          <b>Quan sát bị động</b> {10 + skillBonus(sheet, 'perception')} · <b>Insight</b> {10 + skillBonus(sheet, 'insight')} · <b>Investigation</b>{' '}
          {10 + skillBonus(sheet, 'investigation')}
        </div>
        {skills.length > 0 && (
          <div>
            <b>Kỹ năng</b> {skills.map((s) => `${s.charAt(0).toUpperCase()}${s.slice(1)} ${fmtMod(skillBonus(sheet, s))}`).join(', ')}
          </div>
        )}
      </div>
    </div>
  );
}
