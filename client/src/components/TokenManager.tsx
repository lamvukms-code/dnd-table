import { useState } from 'react';
import type { Token } from '@dnd-table/shared';
import { useStore } from '../store.js';

type Kind = 'pc' | 'twin' | 'monster' | 'other';
const KIND_VI: Record<Kind, string> = {
  twin: '⚠ Bản đúp của nhân vật (không gắn sheet)',
  pc: 'Nhân vật (gắn sheet)',
  monster: 'Quái / NPC có chỉ số',
  other: 'Token khác',
};
const ORDER: Kind[] = ['twin', 'pc', 'monster', 'other'];

/**
 * DM list of every token on the active scene: find one on the map, hide/show it, delete it, or
 * delete several at once. A token named like a character but not linked to its sheet is flagged
 * as a duplicate — it takes no damage / HP from the sheet — and can be linked or removed here.
 */
export function TokenManager({ onClose }: { onClose: () => void }) {
  const send = useStore((s) => s.send);
  const room = useStore((s) => s.room);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  if (!room) return null;
  const tokens = room.tokens;
  const sheets = room.sheets;
  const sceneName = room.scenes.find((s) => s.id === room.activeSceneId)?.name ?? '';
  const sheetOf = (t: Token) => sheets.find((s) => s.tokenId === t.id);
  const norm = (s: string) => s.trim().toLowerCase();
  const twinOf = (t: Token) => (sheetOf(t) ? undefined : sheets.find((s) => norm(s.name) === norm(t.label)));
  const kindOf = (t: Token): Kind => (sheetOf(t) ? 'pc' : twinOf(t) ? 'twin' : t.statblock ? 'monster' : 'other');
  const who = (id?: string) => (id ? room.participants.find((p) => p.id === id)?.name ?? '(đã rời)' : 'DM');
  const shown = tokens.filter((t) => !q.trim() || norm(t.label).includes(norm(q)));
  const twins = tokens.filter((t) => kindOf(t) === 'twin');
  // characters with no token on this scene
  const missing = sheets.filter((s) => !s.hiddenFromPlayers && (s.kind ?? 'pc') === 'pc' && !tokens.some((t) => t.id === s.tokenId));

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const remove = (ids: string[]) => {
    if (!ids.length) return;
    const names = ids.map((id) => tokens.find((t) => t.id === id)?.label ?? '?');
    if (!window.confirm(`Xóa ${ids.length} token khỏi cảnh "${sceneName}"?\n${names.join(', ')}`)) return;
    for (const id of ids) send({ t: 'removeToken', id });
    setPicked(new Set());
  };
  const link = (t: Token) => {
    const sh = twinOf(t);
    if (!sh) return;
    const cur = tokens.find((x) => x.id === sh.tokenId);
    const note = cur ? `\nToken đang gắn (${cur.label} ở ô ${Math.round(cur.x)},${Math.round(cur.y)}) sẽ thành bản không gắn — xóa nó sau nếu thừa.` : '';
    if (!window.confirm(`Gắn token này vào sheet ${sh.name}?${note}`)) return;
    send({ t: 'upsertSheet', sheet: { ...sh, tokenId: t.id } });
  };
  const find = (id: string) => useStore.setState((s) => ({ focusTokenReq: { id, n: (s.focusTokenReq?.n ?? 0) + 1 } }));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal token-manager" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            🎯 Token trên bản đồ <span className="hint">— cảnh "{sceneName}", {tokens.length} token (chỉ DM)</span>
          </h3>
          <button className="link" onClick={onClose}>
            ✕
          </button>
        </div>
        {twins.length > 0 && (
          <p className="tm-warn">
            ⚠ {twins.length} token mang tên nhân vật nhưng không gắn sheet (bản đúp): nó không nhận HP / sát thương từ sheet.
            Xóa bản thừa, hoặc "Gắn sheet" nếu đây mới là token đúng.{' '}
            <button onClick={() => remove(twins.map((t) => t.id))}>Xóa hết bản đúp</button>
          </p>
        )}
        {missing.length > 0 && <p className="hint">Chưa có trên cảnh này: {missing.map((s) => s.name).join(', ')} (đặt từ sheet: 📍).</p>}
        <div className="tm-bar">
          <input placeholder="Tìm theo tên…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button disabled={!picked.size} onClick={() => remove([...picked].filter((id) => tokens.some((t) => t.id === id)))}>
            🗑 Xóa {picked.size || ''} đã chọn
          </button>
        </div>
        <div className="tm-list">
          {ORDER.map((k) => {
            const list = shown.filter((t) => kindOf(t) === k);
            if (!list.length) return null;
            return (
              <div key={k} className={`tm-group tm-${k}`}>
                <div className="tm-group-head">
                  {KIND_VI[k]} · {list.length}
                </div>
                {list.map((t) => (
                  <div key={t.id} className={`tm-row ${t.hidden ? 'is-hidden' : ''}`}>
                    <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                    <span className="tm-dot" style={{ background: t.imageUrl ? `center/cover url(${t.imageUrl})` : t.color }} />
                    <span className="tm-name">
                      <b>{t.label}</b>
                      <small>
                        {' '}
                        ô {Math.round(t.x)},{Math.round(t.y)} · {who(t.controllerId)}
                        {t.maxHp != null ? ` · HP ${t.currentHp ?? '?'}/${t.maxHp}` : ''}
                        {t.hidden ? ' · ẩn' : ''}
                      </small>
                    </span>
                    <button title="Tìm trên bản đồ (căn giữa + chọn)" onClick={() => find(t.id)}>
                      🎯
                    </button>
                    <button title={t.hidden ? 'Hiện cho người chơi' : 'Ẩn khỏi người chơi'} onClick={() => send({ t: 'updateToken', id: t.id, patch: { hidden: !t.hidden } })}>
                      {t.hidden ? '🙈' : '👁'}
                    </button>
                    {k === 'twin' && (
                      <button title="Gắn token này vào sheet cùng tên" onClick={() => link(t)}>
                        🔗 Gắn sheet
                      </button>
                    )}
                    <button title="Xóa token" onClick={() => remove([t.id])}>
                      🗑
                    </button>
                  </div>
                ))}
              </div>
            );
          })}
          {!shown.length && <p className="hint">Không có token nào{q ? ' khớp' : ''}.</p>}
        </div>
      </div>
    </div>
  );
}
