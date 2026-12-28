import { isPartySide } from '@dnd-table/shared';
import { flashError, useStore } from './store.js';

/** An attack aimed at the party's own side: asked first (a stray click on the map picks the target). */
export function confirmAllyTarget(targetId: string | undefined, selfTokenId?: string): boolean {
  const room = useStore.getState().room;
  const t = targetId ? room?.tokens.find((x) => x.id === targetId) : undefined;
  if (!room || !t) return true;
  if (t.id === selfTokenId) return window.confirm('Mục tiêu đang là chính nhân vật này. Vẫn đánh?');
  return !isPartySide(t, room.sheets) || window.confirm(`${t.label} là ĐỒNG ĐỘI. Vẫn đánh?`);
}

/**
 * An attack with no target picked. In combat, with the attacker's token on the map, it would roll into
 * the air: the action and once-per-turn extras are spent and nobody takes the damage. A player is told
 * to pick a target; the DM may still roll it.
 */
export function allowNoTarget(attackerTokenId?: string): boolean {
  const st = useStore.getState();
  if (!st.room?.initiative.running || !attackerTokenId || !st.room.tokens.some((t) => t.id === attackerTokenId)) return true;
  if (st.isDm()) return window.confirm('Chưa chọn mục tiêu: đòn không trừ máu ai. Vẫn tung?');
  flashError('Chưa chọn mục tiêu. Bấm một ô ở hàng 🎯 Mục tiêu (hoặc token trên bản đồ) rồi đánh lại.');
  return false;
}
