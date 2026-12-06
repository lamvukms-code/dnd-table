import { edgeFeet, HEALTH_TIER_VI, tokenSpan, type CharacterSheet, type Token } from '@dnd-table/shared';

/**
 * One row of target cards above the attack / spell rows: the token's look, name, distance and what is
 * known of its defences. Enemies first, nearest first; a card beyond every attack's reach is dimmed;
 * the fallen go last. Clicking the chosen card again clears the target.
 */
export function TargetPicker({
  tokens,
  self,
  sheets,
  targetId,
  onPick,
  maxReach,
}: {
  tokens: Token[];
  /** The character's own token (distances are measured from it; it is not a target choice). */
  self: Token | null;
  sheets: Pick<CharacterSheet, 'tokenId'>[];
  targetId: string;
  onPick: (id: string) => void;
  /** The farthest any attack row reaches (feet); cards beyond it are dimmed. Null = unknown. */
  maxReach: number | null;
}) {
  const isEnemy = (t: Token) => !!t.statblock && !t.controllerId && !sheets.some((s) => s.tokenId === t.id);
  const down = (t: Token) => typeof t.currentHp === 'number' && t.currentHp <= 0;
  const dist = (t: Token) => (self ? edgeFeet(self, tokenSpan(self), t, tokenSpan(t)) : null);
  const list = tokens
    .filter((t) => t.id !== self?.id)
    .map((t) => ({ t, d: dist(t), enemy: isEnemy(t), down: down(t) }))
    .sort(
      (a, b) =>
        Number(a.down) - Number(b.down) ||
        Number(b.enemy) - Number(a.enemy) ||
        (a.d ?? 0) - (b.d ?? 0) ||
        a.t.label.localeCompare(b.t.label),
    );
  if (list.length === 0) return <span className="tp-empty">Không có token nào trên bản đồ</span>;
  return (
    <div className="tpick" role="listbox" aria-label="Mục tiêu">
      {list.map(({ t, d, enemy, down: fallen }) => {
        const far = maxReach !== null && d !== null && d > maxReach;
        const tier = t.healthTier ? HEALTH_TIER_VI[t.healthTier] : null;
        const hpPct =
          typeof t.currentHp === 'number' && typeof t.maxHp === 'number' && t.maxHp > 0
            ? Math.max(0, Math.min(100, (t.currentHp / t.maxHp) * 100))
            : null;
        const on = t.id === targetId;
        return (
          <button
            key={t.id}
            type="button"
            role="option"
            aria-selected={on}
            className={['tpick-card', on ? 'on' : '', enemy ? 'enemy' : 'ally', far ? 'far' : '', fallen ? 'down' : ''].filter(Boolean).join(' ')}
            title={[
              t.label,
              d !== null ? `cách ${d} ft` : '',
              far ? `xa hơn mọi đòn của bạn (${maxReach} ft)` : '',
              typeof t.armorClass === 'number' ? `AC ${t.armorClass}` : '',
              typeof t.currentHp === 'number' && typeof t.maxHp === 'number' ? `HP ${t.currentHp}/${t.maxHp}` : tier ? tier.text : '',
              t.hidden ? 'đang ẩn với người chơi' : '',
              on ? '(bấm lần nữa để bỏ chọn)' : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            onClick={() => onPick(on ? '' : t.id)}
          >
            <span
              className="tpick-face"
              style={t.imageUrl ? { backgroundImage: `url(${t.imageUrl})` } : { background: t.color }}
            >
              {!t.imageUrl && t.label.slice(0, 2)}
            </span>
            <span className="tpick-text">
              <span className="tpick-name">
                {t.hidden && '👁 '}
                {t.label}
              </span>
              <span className="tpick-meta">
                {d !== null && <span className="tpick-dist">{d} ft</span>}
                {typeof t.armorClass === 'number' && <span>🛡{t.armorClass}</span>}
                {tier && <span>{tier.icon}</span>}
              </span>
            </span>
            {hpPct !== null && (
              <span className="tpick-hp">
                <span style={{ width: `${hpPct}%` }} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
