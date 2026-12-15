import { Fragment, memo, useState } from 'react';
import { nanoIdish } from '../util.js';
import { initThisRoundCount, type InitiativeEntry } from '@dnd-table/shared';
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

  function setEntries(entries: InitiativeEntry[]) {
    send({ t: 'initSet', entries });
  }
  /** Only entries linked to a character sheet can be drag-swapped — never a monster's turn. */
  function isPlayerEntry(e: InitiativeEntry): boolean {
    return !!e.tokenId && sheets.some((s) => s.tokenId === e.tokenId);
  }
  function adjacentTo(idA: string, idB: string): boolean {
    const i = init.entries.findIndex((x) => x.id === idA);
    const j = init.entries.findIndex((x) => x.id === idB);
    return i >= 0 && j >= 0 && Math.abs(i - j) === 1;
  }
  /** DM: may this entry be moved? In combat the active one is locked (its turn has started). */
  function dmMovable(e: InitiativeEntry): boolean {
    return isDm && !(init.running && init.entries[0]?.id === e.id);
  }
  /** DM: move entry `id` to index `to` (the active entry in combat stays at 0). */
  function moveTo(id: string, to: number) {
    const ids = init.entries.map((x) => x.id);
    const from = ids.indexOf(id);
    if (from < 0) return;
    const min = init.running ? 1 : 0;
    const dest = Math.max(min, Math.min(ids.length - 1, to));
    if (dest === from) return;
    ids.splice(from, 1);
    ids.splice(dest, 0, id);
    send({ t: 'initReorder', order: ids });
  }
  const thisRound = initThisRoundCount(init);
  function addManual() {
    if (!name.trim()) return;
    setEntries([
      ...init.entries,
      { id: nanoIdish(), name: name.trim(), initiative: Number(value) || 0, isActive: false, hasGone: false },
    ]);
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
            const draggable = isDm ? dmMovable(e) : swappable;
            const canDrop = (fromId: string | null) =>
              !!fromId &&
              fromId !== e.id &&
              (isDm ? (!init.running || idx > 0) : swappable && adjacentTo(fromId, e.id));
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
                    ? draggable
                      ? 'Kéo thả để đổi thứ tự lượt (thả vào trước / sau vạch "vòng sau" để cho đi trong vòng này / đẩy sang vòng sau)'
                      : 'Lượt đang diễn ra — kết thúc lượt rồi mới đổi chỗ được'
                    : swappable
                      ? 'Kéo sang lượt người chơi liền kề để đổi chỗ'
                      : undefined
                }
                onDragStart={(ev) => {
                  ev.dataTransfer.setData('text/plain', e.id);
                  setDragId(e.id);
                }}
                onContextMenu={(ev) => {
                  if (!isDm) return;
                  const tok = e.tokenId ? useStore.getState().room?.tokens.find((t) => t.id === e.tokenId) : undefined;
                  openContextMenu(
                    ev,
                    [
                      ...(tok
                        ? [{ icon: '🎯', label: 'Tìm trên bản đồ / mở thẻ', onClick: () => useStore.setState((s) => ({ focusTokenReq: { id: tok.id, n: (s.focusTokenReq?.n ?? 0) + 1 } })) }]
                        : []),
                      ...(init.running && idx > 1 && draggable
                        ? [{ icon: '⇤', label: 'Cho đi ngay sau lượt hiện tại', onClick: () => moveTo(e.id, 1) }]
                        : []),
                      ...(draggable && idx > (init.running ? 1 : 0) ? [{ icon: '◂', label: 'Lên trước 1 lượt', onClick: () => moveTo(e.id, idx - 1) }] : []),
                      ...(draggable && idx < init.entries.length - 1 ? [{ icon: '▸', label: 'Lùi sau 1 lượt', onClick: () => moveTo(e.id, idx + 1) }] : []),
                      {
                        icon: '✎',
                        label: `Sửa điểm initiative (${e.initiative})`,
                        onClick: () => {
                          const v = window.prompt(`Initiative của ${e.name}:`, String(e.initiative));
                          if (v === null || v.trim() === '' || Number.isNaN(Number(v))) return;
                          setEntries(init.entries.map((x) => (x.id === e.id ? { ...x, initiative: Number(v) } : x)));
                        },
                      },
                      '-',
                      { icon: '✕', label: 'Bỏ khỏi initiative', danger: true, onClick: () => setEntries(init.entries.filter((x) => x.id !== e.id)) },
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
                  else send({ t: 'initSwapAdjacent', entryIdA: fromId, entryIdB: e.id });
                }}
              >
                <span className="ib-val">{e.initiative}</span>
                <span className="ib-name">{e.name}</span>
                {isDm && expanded && draggable && (
                  <>
                    <button className="link" title="Lên trước 1 lượt" disabled={idx <= (init.running ? 1 : 0)} onClick={() => moveTo(e.id, idx - 1)}>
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
                    onClick={() => setEntries(init.entries.filter((x) => x.id !== e.id))}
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
          <button onClick={() => send({ t: 'initRollAll' })}>Tung cho mọi token</button>
          <button onClick={() => send({ t: 'initStart' })}>Bắt đầu</button>
          <button
            disabled={init.entries.length < 2}
            title="Xáo ngẫu nhiên thứ tự lượt. Trong combat: lượt đang diễn ra giữ nguyên, không ai mất / được thêm lượt trong vòng này"
            onClick={() => send({ t: 'initShuffle' })}
          >
            🔀 Xáo lượt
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
