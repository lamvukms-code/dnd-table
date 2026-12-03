import { useMemo, useState } from 'react';
import { emptyHorde, hordeShares, nightsLeft, resolveHordeNight, type HordeEvent, type HordeOutcome, type HordeSettlement } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { nanoIdish } from '../util.js';
import { HORDE_SEED } from '../campaignData.js';

/**
 * DM-only horde swarm (shared/hordeSwarm.ts): settlements hold out on their supplies against one horde
 * score, which it splits between the standing settlements. Each party long rest = one night: a settlement
 * weaker than its share loses the difference (it feeds the horde),
 * everyone eats, a settlement at 0 falls. Where the party fights that night, the horde surely loses.
 */
const OUTCOME: Record<HordeOutcome, string> = { defended: '🛡 PC giữ — horde thua', held: '✓ Trụ được', beaten: '✗ Thua', fell: '☠ Thất thủ' };

export function HordePanel({ onClose }: { onClose: () => void }) {
  const send = useStore((s) => s.send);
  const h = useStore((s) => s.room?.horde) ?? emptyHorde();
  const [defended, setDefended] = useState<string[]>([]);
  const [label, setLabel] = useState('');
  const [newName, setNewName] = useState('');
  const [newSup, setNewSup] = useState('10');
  const [selId, setSelId] = useState<string | null>(null);
  const [supDelta, setSupDelta] = useState<Record<string, string>>({});
  const [hordeDelta, setHordeDelta] = useState('1');
  const [hordeLabel, setHordeLabel] = useState('');

  const standing = h.settlements.filter((s) => !s.lost);
  const nameOf = (id: string) => h.settlements.find((s) => s.id === id)?.name ?? '(đã xóa)';
  const shares = hordeShares(h);
  const sel = selId ? h.settlements.find((s) => s.id === selId) ?? null : null;
  // what tonight would do, with the same rules the server uses
  const preview = useMemo(
    () => (standing.length ? resolveHordeNight(h, { defended }, { id: 'preview', ts: 0 }).log.at(-1) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [h, defended.join('|')],
  );

  function night() {
    send({ t: 'hordeNight', defended: defended.filter((id) => standing.some((s) => s.id === id)), label: label || undefined });
    setDefended([]);
    setLabel('');
  }

  function addNew() {
    const name = newName.trim();
    if (!name) return;
    send({ t: 'hordeSettlementUpsert', settlement: { id: nanoIdish(), name, supplies: Math.max(0, Math.round(Number(newSup) || 0)) } });
    setNewName('');
  }

  function upsert(s: HordeSettlement) {
    send({ t: 'hordeSettlementUpsert', settlement: s });
  }

  function seed() {
    if (h.settlements.length && !window.confirm('Thay toàn bộ khu định cư, điểm horde và nhật ký bằng dữ liệu mẫu của campaign?')) return;
    send({ t: 'hordeReplace', state: { ...HORDE_SEED, log: [] } });
  }

  const toggle = (id: string) => setDefended((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal horde-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            🧟 Horde swarm <span className="hint">(chỉ DM)</span>
          </h3>
          <button className="link" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="wi-top">
          <span className="hd-score" title="Điểm quân số của horde: mỗi đêm chia đều cho các khu còn đứng, phần lẻ dồn vào khu yếu nhất">
            🧟 Horde: <strong>{h.horde}</strong>
          </span>
          <label title="Mỗi đêm (mỗi long rest) mỗi khu tiêu bấy nhiêu supplies, trừ khi khu đó có mức riêng">
            Tiêu mỗi đêm
            <input type="number" min={0} value={h.decay} onChange={(e) => send({ t: 'hordeSettings', decay: Number(e.target.value) })} />
          </label>
          <button disabled={!h.log.length} title="Hoàn tác thay đổi gần nhất" onClick={() => send({ t: 'hordeUndo' })}>
            ↶ Hoàn tác
          </button>
          {HORDE_SEED.settlements?.length ? (
            <button title="Nạp khu định cư và điểm horde từ dữ liệu campaign (hordes.local.json)" onClick={seed}>
              📥 Nạp mẫu campaign
            </button>
          ) : null}
        </div>

        <div className="hd-adjust">
          <input type="number" value={hordeDelta} onChange={(e) => setHordeDelta(e.target.value)} title="± điểm horde" />
          <input placeholder="Lý do (vd NPC chết, phá ổ quái…)" value={hordeLabel} onChange={(e) => setHordeLabel(e.target.value)} />
          <button
            onClick={() => {
              send({ t: 'hordeAdjust', delta: Number(hordeDelta), label: hordeLabel || undefined });
              setHordeLabel('');
            }}
          >
            Đổi điểm horde
          </button>
          <button title="Một NPC chết: horde +1" onClick={() => send({ t: 'hordeAdjust', delta: 1, label: 'NPC chết' })}>
            ☠ NPC chết +1
          </button>
        </div>

        <div className="wi-body">
          <div className="wi-col">
            <div className="hd-list">
              {h.settlements.map((s) => {
                const left = nightsLeft(s, h);
                const share = shares.get(s.id) ?? 0;
                const danger = !s.lost && share > s.supplies;
                return (
                  <div key={s.id} className={`hd-row ${s.lost ? 'lost' : ''} ${danger ? 'danger' : ''} ${s.id === selId ? 'on' : ''}`}>
                    <label className="wi-check" title="PC tham chiến ở đây đêm nay: horde chắc chắn thua">
                      <input type="checkbox" disabled={s.lost} checked={defended.includes(s.id)} onChange={() => toggle(s.id)} />
                      🛡
                    </label>
                    <button className="link hd-name" onClick={() => setSelId(s.id === selId ? null : s.id)}>
                      {s.lost ? '☠ ' : ''}
                      {s.name}
                    </button>
                    <span className="hd-sup" title="Supplies (điểm của khu)">
                      {s.supplies}
                    </span>
                    <span className="hint hd-share" title="Phần horde đánh vào khu này đêm nay (horde chia đều cho các khu còn đứng)">
                      {s.lost ? '' : `⚔${share}`}
                    </span>
                    <span className="hint" title="Số đêm còn trụ nếu không có gì thay đổi (không tiếp tế, PC không giữ khu nào; tính cả việc khu khác sập làm phần chia lớn lên)">
                      {s.lost ? 'mất' : left === Infinity ? '∞' : `~${left} đêm`}
                    </span>
                    <input
                      type="number"
                      placeholder="±"
                      title="Tiếp tế (+) hoặc mất supplies (−)"
                      value={supDelta[s.id] ?? ''}
                      onChange={(e) => setSupDelta({ ...supDelta, [s.id]: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && Number(supDelta[s.id])) {
                          send({ t: 'hordeSupplies', changes: [{ settlementId: s.id, delta: Number(supDelta[s.id]) }], label: `${Number(supDelta[s.id]) > 0 ? 'Tiếp tế' : 'Mất supplies'}: ${s.name}` });
                          setSupDelta({ ...supDelta, [s.id]: '' });
                        }
                      }}
                    />
                    <span className="hd-bar" title="Supplies so với phần horde đánh vào khu này">
                      <span style={{ width: `${Math.min(100, (s.supplies / Math.max(1, share, s.supplies)) * 100)}%` }} />
                    </span>
                  </div>
                );
              })}
              {!h.settlements.length && <p className="hint">Chưa có khu định cư nào. Thêm ở dưới{HORDE_SEED.settlements?.length ? ' hoặc nạp mẫu campaign' : ''}.</p>}
              {h.settlements.length > 0 && <p className="hint">Ô ± cuối dòng: gõ số rồi Enter để tiếp tế / trừ supplies.</p>}
            </div>
            <div className="wi-add">
              <input placeholder="Tên khu định cư mới" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addNew()} />
              <input type="number" min={0} title="Supplies ban đầu" value={newSup} onChange={(e) => setNewSup(e.target.value)} />
              <button onClick={addNew}>＋ Thêm</button>
            </div>

            {sel && (
              <div className="wi-edit">
                <div className="wi-edit-row">
                  <input key={`n-${sel.id}`} defaultValue={sel.name} onBlur={(e) => e.target.value.trim() && e.target.value !== sel.name && upsert({ ...sel, name: e.target.value })} />
                  <button
                    className="link danger"
                    title="Xóa khu định cư"
                    onClick={() => {
                      if (window.confirm(`Xóa "${sel.name}"?`)) {
                        send({ t: 'hordeSettlementRemove', id: sel.id });
                        setSelId(null);
                      }
                    }}
                  >
                    🗑
                  </button>
                </div>
                <label>
                  Tiêu mỗi đêm (để trống = mặc định {h.decay})
                  <input
                    key={`d-${sel.id}`}
                    type="number"
                    min={0}
                    defaultValue={sel.decay ?? ''}
                    onBlur={(e) => upsert({ ...sel, decay: e.target.value === '' ? undefined : Number(e.target.value) })}
                  />
                </label>
                <textarea
                  key={`note-${sel.id}`}
                  rows={3}
                  placeholder="Ghi chú DM: ai ở đây, mất khu này thì sao…"
                  defaultValue={sel.note ?? ''}
                  onBlur={(e) => e.target.value !== (sel.note ?? '') && upsert({ ...sel, note: e.target.value || undefined })}
                />
              </div>
            )}
          </div>

          <div className="wi-col">
            <div className="wi-event">
              <strong>🌙 Đêm horde (mỗi lần cả nhóm long rest)</strong>
              <input placeholder="Ghi chú đêm (vd Đêm 3, sau trận ở mỏ)" value={label} onChange={(e) => setLabel(e.target.value)} />
              <p className="hint">Đánh dấu 🛡 ở khu PC tham chiến đêm nay: horde chắc chắn thua ở đó.</p>
              {preview?.results && (
                <div className="wi-preview">
                  <span className="hint">Kết quả dự kiến:</span>
                  <NightLines e={preview} nameOf={nameOf} />
                </div>
              )}
              <button className="primary" disabled={!standing.length} onClick={night}>
                Giải quyết đêm horde
              </button>
              <p className="hint">
                Mỗi khu so supplies với điểm horde (lúc đầu đêm). Horde lớn hơn: khu thua, mất phần chênh lệch, phần đó cộng vào horde. Sau trận mọi khu tiêu supplies. Về 0 =
                thất thủ. Khu có PC giữ luôn thắng nhưng vẫn tiêu supplies.
              </p>
            </div>

            <div className="wi-log">
              <strong>Nhật ký ({h.log.length})</strong>
              {[...h.log].reverse().map((e) => (
                <div key={e.id} className="wi-log-item">
                  <div>
                    <strong>{e.label}</strong>{' '}
                    <span className="hint">
                      horde {e.hordeBefore}
                      {e.hordeAfter !== e.hordeBefore ? ` → ${e.hordeAfter}` : ''} · {new Date(e.ts).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>
                  {e.results && <NightLines e={e} nameOf={nameOf} />}
                  {e.changes && (
                    <div className="wi-chips">
                      {e.changes.map((c) => (
                        <span key={c.settlementId} className={c.delta > 0 ? 'up' : 'down'}>
                          {nameOf(c.settlementId)} {c.delta > 0 ? '+' : ''}
                          {c.delta}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {!h.log.length && <p className="hint">Chưa có đêm nào.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function NightLines({ e, nameOf }: { e: HordeEvent; nameOf: (id: string) => string }) {
  return (
    <div className="hd-night">
      {e.results!.map((r) => (
        <div key={r.settlementId} className={`hd-out ${r.outcome}`}>
          <span>{nameOf(r.settlementId)}</span>
          <span>{OUTCOME[r.outcome]}</span>
          <span className="hint">
            supplies {r.before} vs horde ⚔{r.horde}
            {r.diff ? ` · thua ${r.diff} điểm, horde +${r.diff}` : ''}
            {r.eaten ? ` · tiêu ${r.eaten}` : ''} · còn {r.after}
          </span>
        </div>
      ))}
      <div className="hint">
        Horde {e.hordeBefore} → <strong>{e.hordeAfter}</strong>
      </div>
    </div>
  );
}
