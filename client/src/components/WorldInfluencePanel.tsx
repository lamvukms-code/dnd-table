import { useMemo, useState } from 'react';
import {
  applyInfluence,
  DEFAULT_REACTION_PCT,
  eldritchInfluence,
  emptyWorldInfluence,
  influenceTier,
  stanceBetween,
  WORLD_INFLUENCE_TOTAL,
  type FactionStance,
  type InfluenceEventKind,
  type WorldFaction,
} from '@dnd-table/shared';
import { useStore } from '../store.js';
import { nanoIdish } from '../util.js';
import { WORLD_FACTIONS_SEED } from '../campaignData.js';

/**
 * DM-only world politics: the setting's powers share a fixed pool of influence (shared/worldInfluence.ts).
 * Log a player deed or a world event → the points move zero-sum, and factions with a stance toward the
 * ones that moved react. Factions/relations come from the DM (or the campaign's factions.local.json seed).
 */
const STANCE_LABEL: Record<FactionStance, string> = {
  [-2]: '⚔ Tử thù',
  [-1]: '✖ Đối địch',
  0: '· Trung lập',
  1: '✓ Thân thiện',
  2: '★ Đồng minh / phục tùng',
};
const STANCES: FactionStance[] = [-2, -1, 0, 1, 2];
const KIND_LABEL: Record<InfluenceEventKind, string> = { player: '🧑 Người chơi', world: '🌍 Sự kiện', edit: '✎ DM chỉnh' };

interface Row {
  factionId: string;
  delta: string;
}

export function WorldInfluencePanel({ onClose }: { onClose: () => void }) {
  const send = useStore((s) => s.send);
  const w = useStore((s) => s.room?.worldInfluence) ?? emptyWorldInfluence();
  const [selId, setSelId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<InfluenceEventKind>('player');
  const [rows, setRows] = useState<Row[]>([{ factionId: '', delta: '' }]);
  const [react, setReact] = useState(true);
  const [newName, setNewName] = useState('');
  const [newPts, setNewPts] = useState('50');

  const byId = useMemo(() => new Map(w.factions.map((f) => [f.id, f])), [w.factions]);
  const sorted = useMemo(() => [...w.factions].sort((a, b) => b.points - a.points), [w.factions]);
  const eldritch = eldritchInfluence(w);
  const sel = selId ? byId.get(selId) ?? null : null;

  const changes = rows
    .map((r) => ({ factionId: r.factionId, delta: Math.round(Number(r.delta) || 0) }))
    .filter((c) => c.factionId && c.delta);
  // what the event would do, computed locally with the same rules the server uses
  const preview = useMemo(
    () => (changes.length ? applyInfluence(w, { label, kind, changes, react }, { id: 'preview', ts: 0 }).log.at(-1) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [w, JSON.stringify(changes), react],
  );

  function apply() {
    if (!changes.length) return;
    send({ t: 'worldInfluenceApply', label: label || 'Sự kiện', kind, changes, react });
    setLabel('');
    setRows([{ factionId: '', delta: '' }]);
  }

  function upsert(f: WorldFaction) {
    send({ t: 'worldFactionUpsert', faction: f });
  }

  function addNew() {
    const name = newName.trim();
    if (!name) return;
    const id = nanoIdish();
    upsert({ id, name, color: PALETTE[w.factions.length % PALETTE.length], points: Math.max(0, Math.round(Number(newPts) || 0)) });
    setNewName('');
    setSelId(id);
  }

  function seed() {
    if (w.factions.length && !window.confirm('Thay toàn bộ thế lực, quan hệ và nhật ký hiện tại bằng danh sách mẫu của campaign?')) return;
    send({ t: 'worldInfluenceReplace', state: { ...WORLD_FACTIONS_SEED, log: [] } });
  }

  const nameOf = (id: string) => byId.get(id)?.name ?? '(đã xóa)';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal world-inf" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>🌐 Ảnh hưởng thế giới <span className="hint">(chỉ DM)</span></h3>
          <button className="link" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="wi-top">
          <span title="Tổng điểm của các thế lực eldritch và tay sai của chúng — cùng thang 0–1000 với bộ đếm eldritch">
            👁 Ảnh hưởng eldritch: <strong>{eldritch}</strong> / {WORLD_INFLUENCE_TOTAL}
          </span>
          <label title="Mức phản ứng: tổng phần các phe đối địch giành lại (và tổng phần đồng minh hưởng lây) = % này của thay đổi, chia theo quan hệ (±2 gấp đôi ±1)">
            Phản ứng
            <input
              type="number"
              min={0}
              max={100}
              value={w.reactionPct ?? DEFAULT_REACTION_PCT}
              onChange={(e) => send({ t: 'worldInfluenceSettings', reactionPct: Number(e.target.value) })}
            />
            %
          </label>
          <button disabled={!w.log.length} title="Hoàn tác sự kiện gần nhất" onClick={() => send({ t: 'worldInfluenceUndo' })}>
            ↶ Hoàn tác
          </button>
          {WORLD_FACTIONS_SEED.factions?.length ? (
            <button title="Nạp danh sách thế lực và quan hệ từ dữ liệu campaign (factions.local.json)" onClick={seed}>
              📥 Nạp mẫu campaign
            </button>
          ) : null}
        </div>

        {w.factions.length > 0 && (
          <div className="wi-stack" title="Cán cân 1000 điểm">
            {sorted.map((f) => (
              <span
                key={f.id}
                style={{ flexGrow: f.points, background: f.color }}
                title={`${f.name}: ${f.points}`}
                onClick={() => setSelId(f.id)}
              />
            ))}
          </div>
        )}

        <div className="wi-body">
          <div className="wi-col">
            <div className="wi-list">
              {sorted.map((f) => (
                <button key={f.id} className={`wi-fac ${f.id === selId ? 'on' : ''}`} onClick={() => setSelId(f.id === selId ? null : f.id)}>
                  <span className="wi-dot" style={{ background: f.color }} />
                  <span className="wi-name">
                    {f.eldritch && '👁 '}
                    {f.name}
                    {f.patronId && <small> ← {nameOf(f.patronId)}</small>}
                  </span>
                  <span className="wi-pts">{f.points}</span>
                  <span className="wi-tier">{influenceTier(f.points)}</span>
                  <span className="wi-bar">
                    <span style={{ width: `${(f.points / WORLD_INFLUENCE_TOTAL) * 100}%`, background: f.color }} />
                  </span>
                </button>
              ))}
              {!w.factions.length && <p className="hint">Chưa có thế lực nào. Thêm ở dưới{WORLD_FACTIONS_SEED.factions?.length ? ' hoặc nạp mẫu campaign' : ''}.</p>}
            </div>
            <div className="wi-add">
              <input placeholder="Tên thế lực mới" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addNew()} />
              <input type="number" min={0} max={WORLD_INFLUENCE_TOTAL} title="Điểm khởi đầu (lấy từ các phe khác theo tỷ lệ)" value={newPts} onChange={(e) => setNewPts(e.target.value)} />
              <button onClick={addNew}>＋ Thêm</button>
            </div>

            {sel && (
              <div className="wi-edit">
                <div className="wi-edit-row">
                  <input type="color" value={sel.color} onChange={(e) => upsert({ ...sel, color: e.target.value })} />
                  <input
                    key={`n-${sel.id}`}
                    defaultValue={sel.name}
                    onBlur={(e) => e.target.value.trim() && e.target.value !== sel.name && upsert({ ...sel, name: e.target.value })}
                  />
                  <button
                    className="link danger"
                    title="Xóa thế lực (điểm chia lại cho các phe còn lại)"
                    onClick={() => {
                      if (window.confirm(`Xóa "${sel.name}"? ${sel.points} điểm sẽ chia lại cho các phe khác.`)) {
                        send({ t: 'worldFactionRemove', id: sel.id });
                        setSelId(null);
                      }
                    }}
                  >
                    🗑
                  </button>
                </div>
                <label className="wi-check">
                  <input type="checkbox" checked={!!sel.eldritch} onChange={(e) => upsert({ ...sel, eldritch: e.target.checked || undefined })} />
                  Thế lực eldritch (ngoại thần…) — tính vào ảnh hưởng eldritch
                </label>
                <label>
                  Phục vụ / thuộc về
                  <select value={sel.patronId ?? ''} onChange={(e) => upsert({ ...sel, patronId: e.target.value || undefined })}>
                    <option value="">— độc lập —</option>
                    {w.factions
                      .filter((f) => f.id !== sel.id)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                  </select>
                </label>
                <textarea
                  key={`note-${sel.id}`}
                  rows={3}
                  placeholder="Ghi chú DM: mục tiêu, thủ lĩnh, điều gì làm phe này mạnh lên / yếu đi…"
                  defaultValue={sel.note ?? ''}
                  onBlur={(e) => e.target.value !== (sel.note ?? '') && upsert({ ...sel, note: e.target.value || undefined })}
                />
                <div className="wi-rel">
                  <strong>Quan hệ</strong>
                  {w.factions
                    .filter((f) => f.id !== sel.id)
                    .map((f) => {
                      const s = stanceBetween(w, sel.id, f.id);
                      return (
                        <label key={f.id} className={`stance-${s}`}>
                          <span>{f.name}</span>
                          <select value={s} onChange={(e) => send({ t: 'worldRelationSet', a: sel.id, b: f.id, stance: Number(e.target.value) as FactionStance })}>
                            {STANCES.map((v) => (
                              <option key={v} value={v}>
                                {STANCE_LABEL[v]}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          <div className="wi-col">
            <div className="wi-event">
              <strong>Ghi một sự kiện</strong>
              <div className="wi-edit-row">
                <select value={kind} onChange={(e) => setKind(e.target.value as InfluenceEventKind)}>
                  <option value="player">{KIND_LABEL.player}</option>
                  <option value="world">{KIND_LABEL.world}</option>
                  <option value="edit">{KIND_LABEL.edit}</option>
                </select>
                <input placeholder="Chuyện gì xảy ra? (vd Nhóm phá nghi lễ ở mỏ)" value={label} onChange={(e) => setLabel(e.target.value)} />
              </div>
              {rows.map((r, i) => (
                <div key={i} className="wi-edit-row">
                  <select value={r.factionId} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, factionId: e.target.value } : x)))}>
                    <option value="">— thế lực —</option>
                    {sorted.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.points})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    placeholder="±điểm"
                    value={r.delta}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, delta: e.target.value } : x)))}
                  />
                  {rows.length > 1 && (
                    <button className="link" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                  )}
                </div>
              ))}
              <div className="wi-edit-row">
                <button className="link" onClick={() => setRows([...rows, { factionId: '', delta: '' }])}>
                  ＋ thêm thế lực
                </button>
                <label className="wi-check">
                  <input type="checkbox" checked={react} onChange={(e) => setReact(e.target.checked)} />
                  Các phe khác phản ứng
                </label>
              </div>
              {preview && (
                <div className="wi-preview">
                  <span className="hint">Kết quả dự kiến (tổng vẫn {WORLD_INFLUENCE_TOTAL}):</span>
                  <Changes changes={preview.changes} nameOf={nameOf} />
                  {preview.reactions?.map((x, i) => (
                    <div key={i} className="wi-react">
                      ↳ {x}
                    </div>
                  ))}
                </div>
              )}
              <button className="primary" disabled={!changes.length} onClick={apply}>
                Áp dụng
              </button>
              <p className="hint">
                Điểm tăng của một phe được lấy từ các phe còn lại theo tỷ lệ điểm họ đang giữ (và ngược lại), tổng luôn là {WORLD_INFLUENCE_TOTAL}. Phản ứng (tối đa{' '}
                {w.reactionPct ?? DEFAULT_REACTION_PCT}% thay đổi, chia theo mức quan hệ): tử thù / đối địch giành lại một phần khi phe kia mạnh lên và thừa thế khi nó yếu
                đi; đồng minh hưởng lây; phe phục tùng / đồng minh ★ bị kéo theo khi chủ suy yếu và không gánh phần chia của chủ.
              </p>
            </div>

            <div className="wi-log">
              <strong>Nhật ký ({w.log.length})</strong>
              {[...w.log].reverse().map((e) => (
                <div key={e.id} className="wi-log-item">
                  <div>
                    <span className="hint">{KIND_LABEL[e.kind]}</span> <strong>{e.label}</strong>{' '}
                    <span className="hint">{new Date(e.ts).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  </div>
                  <Changes changes={e.changes} nameOf={nameOf} />
                  {e.reactions?.map((x, i) => (
                    <div key={i} className="wi-react">
                      ↳ {x}
                    </div>
                  ))}
                </div>
              ))}
              {!w.log.length && <p className="hint">Chưa có sự kiện nào.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Changes({ changes, nameOf }: { changes: { factionId: string; delta: number }[]; nameOf: (id: string) => string }) {
  return (
    <div className="wi-chips">
      {[...changes]
        .sort((a, b) => b.delta - a.delta)
        .map((c) => (
          <span key={c.factionId} className={c.delta > 0 ? 'up' : 'down'}>
            {nameOf(c.factionId)} {c.delta > 0 ? '+' : ''}
            {c.delta}
          </span>
        ))}
    </div>
  );
}

const PALETTE = ['#c0392b', '#8e44ad', '#2980b9', '#16a085', '#d4a24e', '#d35400', '#7f8c8d', '#27ae60', '#e84393', '#6c5ce7', '#00a8a8', '#b33939'];
