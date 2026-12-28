import { Fragment, memo, useState } from 'react';
import { initThisRoundCount, passiveHas, type InitiativeEntry } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { openContextMenu } from '../contextMenu.js';

/** Initiative strip: a pill in the top HUD row, between the action icons and the party. */
function InitiativeBarImpl() {
  const send = useStore((s) => s.send);
  const isDm = useStore((s) => s.isDm());
  const init = useStore((s) => s.room?.initiative)!;
  const sheets = useStore((s) => s.room?.sheets)!;
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);

  const meId = useStore((s) => s.participantId);
  const tokens = useStore((s) => s.room?.tokens);
  /** Only entries linked to a character sheet can be drag-swapped — never a monster's turn. */
  function isPlayerEntry(e: InitiativeEntry): boolean {
    return !!e.tokenId && sheets.some((s) => s.tokenId === e.tokenId);
  }
  /** Entry this viewer may trade for the dragged one with Alert (own character has the feat; the DM just reorders). */
  function alertSwap(idA: string | null, idB: string): boolean {
    const [a, b] = [idA, idB].map((id) => init.entries.find((x) => x.id === id));
    if (!a || !b || a === b || !isPlayerEntry(a) || !isPlayerEntry(b)) return false;
    if (init.running && (init.round > 1 || [a, b].some((e) => e.hasGone || e.isActive))) return false;
    return sheets.some((s) => s.ownerId === meId && (s.tokenId === a.tokenId || s.tokenId === b.tokenId) && passiveHas(s, 'initiativeProf'));
  }
  const myAlertEntry = isDm ? undefined : init.entries.find((e) => sheets.some((s) => s.ownerId === meId && s.tokenId === e.tokenId && passiveHas(s, 'initiativeProf')));
  /** Start: characters standing on the map without an entry would silently sit the fight out. */
  function start() {
    const missing = sheets.filter((s) => tokens?.some((t) => t.id === s.tokenId && !t.hidden) && !init.entries.some((e) => e.tokenId === s.tokenId));
    const rollMissing =
      missing.length > 0 &&
      window.confirm(`${missing.map((s) => s.name).join(', ')} chưa có lượt.\n\nOK = tung initiative giúp rồi bắt đầu.\nHủy = bắt đầu không có họ.`);
    send({ t: 'initStart', rollMissing });
  }
  function adjacentTo(idA: string, idB: string): boolean {
    const i = init.entries.findIndex((x) => x.id === idA);
    const j = init.entries.findIndex((x) => x.id === idB);
    return i >= 0 && j >= 0 && Math.abs(i - j) === 1;
  }
  /** DM: move entry `id` to index `to`. In combat, index 0 = takes the turn now. */
  function moveTo(id: string, to: number) {
    const ids = init.entries.map((x) => x.id);
    const from = ids.indexOf(id);
    if (from < 0) return;
    const dest = Math.max(0, Math.min(ids.length - 1, to));
    if (dest === from) return;
    ids.splice(from, 1);
    ids.splice(dest, 0, id);
    send({ t: 'initReorder', order: ids });
  }
  const thisRound = initThisRoundCount(init);
  function addManual() {
    if (!name.trim()) return;
    send({ t: 'initAdd', name: name.trim(), initiative: Number(value) || 0 });
    setName('');
    setValue('');
  }

  return (
    <div className={`init-bar ${expanded ? 'expanded' : ''}`}>
      <div className={`ib-row ${isDm ? 'has-toolbar' : ''}`}>
        <button className="ib-toggle" onClick={() => setExpanded((v) => !v)} title="Initiative">
          ⚔ Initiative {expanded ? '▴' : '▾'}
        </button>
        {init.running && (
          <span className="ib-round" title="Vòng chiến đấu">
            Vòng {init.round}
          </span>
        )}

        <ol className="ib-track">
          {init.entries.map((e, idx) => {
            const swappable = isPlayerEntry(e);
            const draggable = isDm || swappable;
            const canDrop = (fromId: string | null) =>
              !!fromId &&
              fromId !== e.id &&
              (isDm || (swappable && (adjacentTo(fromId, e.id) || alertSwap(fromId, e.id))));
            const dragOverOk = canDrop(dragId);
            return (
              <Fragment key={e.id}>
              {init.running && idx === thisRound && idx > 0 && (
                <li className="ib-divider" title="Từ đây trở đi đã đi trong vòng này — lượt kế của họ ở vòng sau">
                  ⟳ vòng sau
                </li>
              )}
              <li
                className={[
                  e.isActive ? 'active' : e.hasGone ? 'gone' : '',
                  draggable ? 'swappable' : '',
                  dragOverOk ? 'drop-ok' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                draggable={draggable}
                title={
                  isDm
                    ? 'Kéo thả để đổi thứ tự lượt. Trong combat: thả lên đầu = đi ngay bây giờ; trước / sau vạch "vòng sau" = đi trong vòng này / vòng sau'
                    : swappable
                      ? 'Kéo sang lượt người chơi liền kề để đổi chỗ (có Alert: chuột phải hoặc kéo sang bất kỳ đồng đội nào)'
                      : undefined
                }
                onDragStart={(ev) => {
                  ev.dataTransfer.setData('text/plain', e.id);
                  setDragId(e.id);
                }}
                onContextMenu={(ev) => {
                  if (!isDm) {
                    if (!myAlertEntry || !alertSwap(myAlertEntry.id, e.id)) return;
                    return openContextMenu(ev, [{ icon: '🔁', label: `Đổi lượt với ${e.name} (Alert)`, onClick: () => send({ t: 'initAlertSwap', entryIdA: myAlertEntry.id, entryIdB: e.id }) }], e.name);
                  }
                  const tok = e.tokenId ? useStore.getState().room?.tokens.find((t) => t.id === e.tokenId) : undefined;
                  openContextMenu(
                    ev,
                    [
                      ...(tok
                        ? [{ icon: '🎯', label: 'Tìm trên bản đồ / mở thẻ', onClick: () => useStore.setState((s) => ({ focusTokenReq: { id: tok.id, n: (s.focusTokenReq?.n ?? 0) + 1 } })) }]
                        : []),
                      ...(init.running && idx > 0 ? [{ icon: '⏭', label: 'Cho đi NGAY bây giờ', onClick: () => moveTo(e.id, 0) }] : []),
                      ...(init.running && idx > 1
                        ? [{ icon: '⇤', label: 'Cho đi ngay sau lượt hiện tại', onClick: () => moveTo(e.id, 1) }]
                        : []),
                      ...(idx > 0 ? [{ icon: '◂', label: 'Lên trước 1 lượt', onClick: () => moveTo(e.id, idx - 1) }] : []),
                      ...(idx < init.entries.length - 1 ? [{ icon: '▸', label: 'Lùi sau 1 lượt', onClick: () => moveTo(e.id, idx + 1) }] : []),
                      {
                        icon: '✎',
                        label: `Sửa điểm initiative (${e.initiative})`,
                        onClick: () => {
                          const v = window.prompt(`Initiative của ${e.name}:`, String(e.initiative));
                          if (v === null || v.trim() === '' || Number.isNaN(Number(v))) return;
                          send({ t: 'initEdit', id: e.id, initiative: Number(v) });
                        },
                      },
                      '-',
                      { icon: '✕', label: 'Bỏ khỏi initiative', danger: true, onClick: () => send({ t: 'initRemove', id: e.id }) },
                    ],
                    e.name,
                  );
                }}
                onDragEnd={() => setDragId(null)}
                onDragOver={(ev) => {
                  if (canDrop(dragId)) ev.preventDefault();
                }}
                onDrop={(ev) => {
                  ev.preventDefault();
                  const fromId = dragId ?? ev.dataTransfer.getData('text/plain');
                  setDragId(null);
                  if (!canDrop(fromId)) return;
                  if (isDm) moveTo(fromId, idx);
                  else if (alertSwap(fromId, e.id)) send({ t: 'initAlertSwap', entryIdA: fromId, entryIdB: e.id });
                  else send({ t: 'initSwapAdjacent', entryIdA: fromId, entryIdB: e.id });
                }}
              >
                <span className="ib-val">{e.initiative}</span>
                <span className="ib-name">{e.name}</span>
                {isDm && expanded && (
                  <>
                    <button className="link" title="Lên trước 1 lượt" disabled={idx === 0} onClick={() => moveTo(e.id, idx - 1)}>
                      ◂
                    </button>
                    <button className="link" title="Lùi sau 1 lượt" disabled={idx >= init.entries.length - 1} onClick={() => moveTo(e.id, idx + 1)}>
                      ▸
                    </button>
                    {init.running && idx !== 1 && (
                      <button className="link" title="Cho đi ngay sau lượt hiện tại" onClick={() => moveTo(e.id, 1)}>
                        ⇤
                      </button>
                    )}
                  </>
                )}
                {isDm && expanded && (
                  <button
                    className="link"
                    title="Bỏ khỏi initiative"
                    onClick={() => send({ t: 'initRemove', id: e.id })}
                  >
                    ✕
                  </button>
                )}
              </li>
              </Fragment>
            );
          })}
          {init.entries.length === 0 && <li className="empty">— trống —</li>}
        </ol>

        {isDm && (
          <div className="ib-controls">
            <button onClick={() => send({ t: 'initPrev' })} title="Lùi lượt">
              ◀
            </button>
            <button
              className="primary"
              onClick={() => send({ t: 'initNext' })}
              title="Kết thúc lượt hiện tại (đẩy về cuối)"
            >
              Kết thúc lượt ▶
            </button>
            {init.entries.length > 0 && (
              <button
                title="Xoá sạch thanh initiative (ví dụ sau khi quái bị xoá thủ công còn sót lại tên) — không hoàn tác được"
                onClick={() => {
                  if (window.confirm('Reset thanh initiative về trống? Không hoàn tác được.')) {
                    send({ t: 'initReset' });
                  }
                }}
              >
                ↺
              </button>
            )}
          </div>
        )}
      </div>

      {isDm && expanded && (
        <div className="ib-tools">
          <button
            title="Tung lại từ đầu cho mọi token (kể cả người chơi) rồi vào trận luôn"
            onClick={() => {
              if (!init.entries.length || window.confirm('Tung lại từ đầu cho MỌI token? Thứ tự và điểm hiện có sẽ mất.')) send({ t: 'initRollAll' });
            }}
          >
            Tung cho mọi token
          </button>
          <button onClick={start}>Bắt đầu</button>
          <button
            disabled={init.entries.length < 2}
            title="Xáo ngẫu nhiên thứ tự lượt. Trong combat: lượt đang diễn ra giữ nguyên, không ai mất / được thêm lượt trong vòng này"
            onClick={() => {
              if (window.confirm('Xáo NGẪU NHIÊN toàn bộ thứ tự? Muốn tự xếp lượt thì kéo thả tên trên thanh initiative.')) send({ t: 'initShuffle' });
            }}
          >
            🎲 Xáo ngẫu nhiên
          </button>
          <button
            className="link"
            onClick={() => {
              if (window.confirm('Reset thanh initiative về trống? Không hoàn tác được.')) {
                send({ t: 'initReset' });
              }
            }}
          >
            Reset
          </button>
          <input
            placeholder="Tên"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addManual()}
          />
          <input
            placeholder="Init"
            type="number"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addManual()}
          />
          <button onClick={addManual}>+ Thêm</button>
        </div>
      )}
    </div>
  );
}

/** Memoised: takes no props, so it only re-renders when its own store selectors change. */
export const InitiativeBar = memo(InitiativeBarImpl);
