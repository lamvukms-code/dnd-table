import {
  BRUTAL_STRIKES,
  CUNNING_STRIKES,
  barbarianLevel,
  brutalStrikeDice,
  brutalStrikeLimit,
  cunningCost,
  cunningStrikeDc,
  cunningStrikeLimit,
  rogueLevel,
  sneakAttackDice,
  sneakStealOf,
  strikePickProblem,
  SNEAK_STEAL_SACRIFICES,
  type Ability,
  type CharacterSheet,
  type SneakStealSacrifice,
} from '@dnd-table/shared';
import { flashError } from '../../store.js';

/**
 * Cunning Strike (Rogue 5+, Devious Strikes at 14) and Brutal Strike (Barbarian 9+) options as
 * chips: picked before the attack, applied on its hit, cleared once the damage is rolled.
 */
export function StrikeChips({ draft, commit, kind }: { draft: CharacterSheet; commit: (s: CharacterSheet) => void; kind: 'cunning' | 'brutal' }) {
  const level = kind === 'cunning' ? rogueLevel(draft) : barbarianLevel(draft);
  const limit = kind === 'cunning' ? cunningStrikeLimit(draft) : brutalStrikeLimit(draft);
  if (!limit) return null;
  const opts = (kind === 'cunning' ? CUNNING_STRIKES : BRUTAL_STRIKES).filter((o) => o.minLevel <= level);
  const field = kind === 'cunning' ? 'cunningArmed' : 'brutalArmed';
  const picked = draft[field] ?? [];

  function toggle(key: string) {
    const next = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key];
    const why = strikePickProblem(draft, kind, next);
    if (why) return flashError(why);
    commit({ ...draft, [field]: next });
  }

  return (
    <span className="strike-chips">
      <span className="cf-label">
        {kind === 'cunning'
          ? `Cunning Strike (DC ${cunningStrikeDc(draft)}, tối đa ${limit}):`
          : `Brutal Strike (+${brutalStrikeDice(draft)}, cần Reckless, tối đa ${limit}):`}
      </span>
      {opts.map((o) => (
        <button key={o.key} className={`cf-btn fr-chip ${picked.includes(o.key) ? 'on' : ''}`} title={o.vi} onClick={() => toggle(o.key)}>
          {o.name}
          {kind === 'cunning' ? ` (−${o.cost}d6)` : ''}
        </button>
      ))}
      {picked.length > 0 && (
        <span className="hint">
          {kind === 'cunning'
            ? draft.sneakAttackArmed
              ? `→ đòn kế: Sneak Attack còn ${sneakAttackDice(draft) - cunningCost(picked)}d6`
              : '→ bật Sneak Attack để dùng'
            : '→ đòn cận chiến kế (khi đang Reckless) bỏ lợi thế, +sát thương'}
        </span>
      )}
    </span>
  );
}

const STEAL_PICKS: { key: 'ac' | Ability; name: string }[] = [
  { key: 'ac', name: 'AC' },
  { key: 'str', name: 'STR' },
  { key: 'dex', name: 'DEX' },
  { key: 'con', name: 'CON' },
  { key: 'int', name: 'INT' },
  { key: 'wis', name: 'WIS' },
  { key: 'cha', name: 'CHA' },
];

/**
 * A subclass's sneak steal: what the next Sneak Attack steals (kept between attacks) and the one
 * die given up for an extra steal (spent with that attack). The server rolls the save on the hit.
 */
export function SneakStealChips({ draft, commit }: { draft: CharacterSheet; commit: (s: CharacterSheet) => void }) {
  const st = sneakStealOf(draft);
  if (!st) return null;
  const pick = draft.sneakSteal?.pick ?? 'ac';
  const sac = draft.sneakSteal?.sacrifice;
  const set = (next: { pick: 'ac' | Ability; sacrifice?: SneakStealSacrifice }) => commit({ ...draft, sneakSteal: next.sacrifice ? next : { pick: next.pick } });
  return (
    <span className="strike-chips">
      <span className="cf-label" title={`Khi Sneak Attack trúng: mục tiêu save ${st.spec.save.toUpperCase()} DC ${st.dc}; trượt thì bị trừ ${st.amount}, bạn được cộng ${st.amount} trong 1 phút. Mỗi kẻ địch 1 lần/trận.`}>
        {st.spec.label} (tự động, {st.spec.save.toUpperCase()} DC {st.dc}, trộm {st.amount}):
      </span>
      {STEAL_PICKS.map((o) => (
        <button key={o.key} className={`cf-btn fr-chip ${pick === o.key ? 'on' : ''}`} onClick={() => set({ pick: o.key, sacrifice: sac })}>
          {o.name}
        </button>
      ))}
      <span className="cf-label">Hi sinh 1d6:</span>
      {SNEAK_STEAL_SACRIFICES.map((o) => (
        <button
          key={o.key}
          className={`cf-btn fr-chip ${sac === o.key ? 'on' : ''}`}
          title={`${o.vi}. Chỉ xảy ra nếu mục tiêu trượt save.`}
          onClick={() => {
            if (sac !== o.key && sneakAttackDice(draft) - cunningCost(draft.cunningArmed ?? []) < 2) return flashError('Cần còn ít nhất 1 xúc xắc Sneak Attack sau khi hi sinh');
            set({ pick, sacrifice: sac === o.key ? undefined : o.key });
          }}
        >
          {o.name}
        </button>
      ))}
      <span className="hint">
        {draft.sneakAttackArmed
          ? `→ đòn kế: trộm ${pick === 'ac' ? 'AC' : pick.toUpperCase()}${sac ? `, Sneak Attack còn ${sneakAttackDice(draft) - cunningCost(draft.cunningArmed ?? []) - 1}d6` : ''}`
          : '→ bật Sneak Attack để dùng'}
      </span>
    </span>
  );
}
