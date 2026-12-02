import { useMemo, useState } from 'react';
import {
  DEFAULT_TRAVEL_MAP,
  TRAVEL_MODE_VI,
  normalizeTravel,
  type EncounterEntry,
  type EncounterMonster,
  type EncounterTable,
  type TravelLocation,
  type TravelMode,
  type TravelState,
} from '@dnd-table/shared';
import { useStore } from '../store.js';
import { nanoIdish } from '../util.js';
import { TRAVEL_SEED } from '../campaignData.js';

/**
 * DM-only travel (shared/travel.ts): start the party on a journey (everyone sees it drawn on the city
 * map, then the table switches to the destination's scene), pin places on the map, and keep the random
 * encounter tables rolled on the road. Edits are a draft until "Lưu".
 */
const MODES: TravelMode[] = ['walk', 'carriage', 'boat', 'other'];
const EMPTY: TravelState = { locations: [], tables: [] };

/** "4 Wolf" / "1d4+1 Ghoul" / "Ghoul" per line ⇄ monsters. */
function parseMonsters(text: string): EncounterMonster[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(\d+(?:d\d+)?(?:\s*[+-]\s*\d+)?)\s*[×x*]?\s+(.+)$/i.exec(l);
      return m ? { name: m[2].trim(), count: m[1].replace(/\s+/g, '') } : { name: l, count: '1' };
    });
}
const monstersText = (ms?: EncounterMonster[]) => (ms ?? []).map((m) => `${m.count} ${m.name}`).join('\n');

export function TravelPanel({ onClose }: { onClose: () => void }) {
  const send = useStore((s) => s.send);
  const saved = useStore((s) => s.room?.travel) ?? EMPTY;
  const scenes = useStore((s) => s.room?.scenes ?? []);
  const cinematic = useStore((s) => s.room?.cinematic);
  const [draft, setDraft] = useState<TravelState>(saved);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'trip' | 'places' | 'tables'>('trip');
  const [selLoc, setSelLoc] = useState<string | null>(null);
  const [selTable, setSelTable] = useState<string | null>(draft.tables[0]?.id ?? null);
  const [fromId, setFromId] = useState(saved.currentId ?? '');
  const [toId, setToId] = useState('');
  const [hours, setHours] = useState('1');
  const [mode, setMode] = useState<TravelMode>('walk');

  const edit = (next: TravelState) => {
    setDraft(next);
    setDirty(true);
  };
  const save = () => {
    const clean = normalizeTravel(draft);
    send({ t: 'travelSet', state: clean });
    setDraft(clean);
    setDirty(false);
    return clean;
  };
  const upLoc = (id: string, patch: Partial<TravelLocation>) => edit({ ...draft, locations: draft.locations.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const upTable = (id: string, patch: Partial<EncounterTable>) => edit({ ...draft, tables: draft.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const upEntry = (t: EncounterTable, i: number, patch: Partial<EncounterEntry>) => upTable(t.id, { entries: t.entries.map((e, k) => (k === i ? { ...e, ...patch } : e)) });
  const loc = draft.locations.find((l) => l.id === selLoc) ?? null;
  const table = draft.tables.find((t) => t.id === selTable) ?? null;
  const mapUrl = draft.mapUrl || DEFAULT_TRAVEL_MAP;
  const pinned = useMemo(() => draft.locations.filter((l) => l.x !== undefined), [draft.locations]);
  const nameOf = (id?: string) => draft.locations.find((l) => l.id === id)?.name ?? '—';
  const seedable = !!(TRAVEL_SEED.locations?.length || TRAVEL_SEED.tables?.length);

  function start() {
    const st = dirty ? save() : draft;
    if (!st.locations.some((l) => l.id === toId)) return window.alert('Chọn điểm đến.');
    send({ t: 'travelStart', toId, fromId: fromId && fromId !== toId ? fromId : undefined, hours: Math.max(0, Number(hours) || 0), mode });
    onClose();
  }

  function loadSeed() {
    const seed = normalizeTravel(TRAVEL_SEED);
    const haveL = new Set(draft.locations.map((l) => l.id));
    const haveT = new Set(draft.tables.map((t) => t.id));
    edit({
      ...draft,
      mapUrl: draft.mapUrl ?? seed.mapUrl,
      locations: [...draft.locations, ...seed.locations.filter((l) => !haveL.has(l.id))],
      tables: [...draft.tables, ...seed.tables.filter((t) => !haveT.has(t.id))],
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal travel-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            🧭 Di chuyển <span className="hint">(chỉ DM)</span>
          </h3>
          <button className="link" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="tp-tabs">
          {(['trip', 'places', 'tables'] as const).map((k) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {k === 'trip' ? '🚶 Lên đường' : k === 'places' ? `📍 Địa điểm (${draft.locations.length})` : `🎲 Bảng encounter (${draft.tables.length})`}
            </button>
          ))}
          <span className="tp-spacer" />
          {seedable && (
            <button onClick={loadSeed} title="Thêm địa điểm / bảng có sẵn của campaign (không ghi đè cái đã có)">
              ⤓ Nạp dữ liệu campaign
            </button>
          )}
          <button className={dirty ? 'primary' : ''} disabled={!dirty} onClick={save}>
            💾 Lưu{dirty ? ' *' : ''}
          </button>
        </div>

        {tab === 'trip' && (
          <div className="tp-trip">
            {cinematic?.kind === 'travel' && <p className="hint">Đang có một chuyến đi trên màn hình (điều khiển ở thanh dưới bản đồ).</p>}
            {!draft.locations.length ? (
              <p className="hint">Chưa có địa điểm nào: thêm ở tab 📍 Địa điểm{seedable ? ' hoặc bấm “Nạp dữ liệu campaign”' : ''}.</p>
            ) : (
              <div className="tp-form">
                <label>
                  Từ
                  <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
                    <option value="">(không rõ / ngoài bản đồ)</option>
                    {draft.locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                        {l.id === draft.currentId ? ' — đang ở đây' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Đến
                  <select value={toId} onChange={(e) => setToId(e.target.value)}>
                    <option value="">— chọn —</option>
                    {draft.locations
                      .filter((l) => l.id !== fromId)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Cách đi
                  <select value={mode} onChange={(e) => setMode(e.target.value as TravelMode)}>
                    {MODES.map((m) => (
                      <option key={m} value={m}>
                        {TRAVEL_MODE_VI[m]}
                      </option>
                    ))}
                  </select>
                </label>
                <label title="Thời gian trong game trôi theo số giờ này">
                  Số giờ
                  <input type="number" min={0} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} />
                </label>
                {toId && (
                  <p className="hint">
                    Tới nơi: {(() => {
                      const to = draft.locations.find((l) => l.id === toId);
                      const sc = scenes.find((s) => s.id === to?.sceneId);
                      const tb = draft.tables.find((t) => t.id === to?.tableId);
                      return `${sc ? `chuyển sang cảnh “${sc.name}”` : 'không đổi cảnh'} · bảng encounter: ${tb?.name ?? '(chọn khi roll)'}`;
                    })()}
                  </p>
                )}
                <button className="primary" disabled={!toId} onClick={start}>
                  🧭 Lên đường
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'places' && (
          <div className="wi-body">
            <div className="wi-col">
              <div className="tp-map" title={loc ? `Bấm lên bản đồ để ghim “${loc.name}”` : 'Chọn một địa điểm rồi bấm lên bản đồ để ghim'}>
                <img
                  src={mapUrl}
                  alt=""
                  draggable={false}
                  onClick={(e) => {
                    if (!loc) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    upLoc(loc.id, { x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000 });
                  }}
                />
                {pinned.map((l) => (
                  <button
                    key={l.id}
                    className={`tp-pin ${l.id === selLoc ? 'on' : ''} ${l.id === draft.currentId ? 'here' : ''}`}
                    style={{ left: `${(l.x ?? 0) * 100}%`, top: `${(l.y ?? 0) * 100}%` }}
                    onClick={() => setSelLoc(l.id)}
                    title={l.name}
                  >
                    <span>{l.name}</span>
                  </button>
                ))}
              </div>
              <label className="tp-row">
                Ảnh bản đồ
                <input value={draft.mapUrl ?? ''} placeholder={DEFAULT_TRAVEL_MAP} onChange={(e) => edit({ ...draft, mapUrl: e.target.value || undefined })} />
              </label>
            </div>
            <div className="wi-col">
              <div className="tp-list">
                {draft.locations.map((l) => (
                  <button key={l.id} className={`link tp-item ${l.id === selLoc ? 'on' : ''}`} onClick={() => setSelLoc(l.id)}>
                    {l.x !== undefined ? '📍' : '·'} {l.name}
                    {l.id === draft.currentId ? ' (đang ở đây)' : ''}
                  </button>
                ))}
                <button
                  onClick={() => {
                    const id = nanoIdish();
                    edit({ ...draft, locations: [...draft.locations, { id, name: 'Địa điểm mới' }] });
                    setSelLoc(id);
                  }}
                >
                  ＋ Thêm địa điểm
                </button>
              </div>
              {loc && (
                <div className="tp-edit">
                  <label className="tp-row">
                    Tên
                    <input value={loc.name} onChange={(e) => upLoc(loc.id, { name: e.target.value })} />
                  </label>
                  <label className="tp-row">
                    Cảnh khi tới
                    <select value={loc.sceneId ?? ''} onChange={(e) => upLoc(loc.id, { sceneId: e.target.value || undefined })}>
                      <option value="">(không đổi cảnh)</option>
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="tp-row">
                    Bảng encounter
                    <select value={loc.tableId ?? ''} onChange={(e) => upLoc(loc.id, { tableId: e.target.value || undefined })}>
                      <option value="">(không có)</option>
                      {draft.tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="tp-row">
                    Ghi chú
                    <input value={loc.note ?? ''} onChange={(e) => upLoc(loc.id, { note: e.target.value || undefined })} />
                  </label>
                  <div className="tp-row">
                    <span className="hint">{loc.x !== undefined ? `Ghim (${loc.x.toFixed(2)}, ${loc.y?.toFixed(2)})` : 'Chưa ghim: bấm lên bản đồ để ghim'}</span>
                    {loc.x !== undefined && (
                      <button className="link" onClick={() => upLoc(loc.id, { x: undefined, y: undefined })}>
                        bỏ ghim
                      </button>
                    )}
                    <button className="link" onClick={() => edit({ ...draft, currentId: loc.id })} title="Đặt vị trí hiện tại của cả nhóm">
                      nhóm đang ở đây
                    </button>
                    <button
                      className="link danger"
                      onClick={() => {
                        if (!window.confirm(`Xóa “${loc.name}”?`)) return;
                        edit({ ...draft, locations: draft.locations.filter((l) => l.id !== loc.id), currentId: draft.currentId === loc.id ? undefined : draft.currentId });
                        setSelLoc(null);
                      }}
                    >
                      xóa
                    </button>
                  </div>
                </div>
              )}
              <p className="hint">Nhóm đang ở: {nameOf(draft.currentId)}</p>
            </div>
          </div>
        )}

        {tab === 'tables' && (
          <div className="wi-body tp-tables">
            <div className="wi-col">
              <div className="tp-list">
                {draft.tables.map((t) => (
                  <button key={t.id} className={`link tp-item ${t.id === selTable ? 'on' : ''}`} onClick={() => setSelTable(t.id)}>
                    {t.name} <span className="hint">d{t.die}{t.chance < 100 ? ` · ${t.chance}%` : ''} · {t.entries.length} dòng</span>
                  </button>
                ))}
                <button
                  onClick={() => {
                    const id = nanoIdish();
                    edit({ ...draft, tables: [...draft.tables, { id, name: 'Bảng mới', die: 6, chance: 100, entries: [] }] });
                    setSelTable(id);
                  }}
                >
                  ＋ Thêm bảng
                </button>
              </div>
            </div>
            <div className="wi-col">
              {table ? (
                <div className="tp-edit">
                  <label className="tp-row">
                    Tên
                    <input value={table.name} onChange={(e) => upTable(table.id, { name: e.target.value })} />
                  </label>
                  <div className="tp-row">
                    <label>
                      Xúc xắc d
                      <input type="number" min={1} className="tp-num" value={table.die} onChange={(e) => upTable(table.id, { die: Math.max(1, Number(e.target.value) || 1) })} />
                    </label>
                    <label title="Mỗi lần roll: trước tiên d100 ≤ tỉ lệ này mới có encounter; 100 = luôn roll trên bảng">
                      Tỉ lệ gặp %
                      <input type="number" min={0} max={100} className="tp-num" value={table.chance} onChange={(e) => upTable(table.id, { chance: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
                    </label>
                    <button
                      className="link danger"
                      onClick={() => {
                        if (!window.confirm(`Xóa bảng “${table.name}”?`)) return;
                        edit({ ...draft, tables: draft.tables.filter((t) => t.id !== table.id), locations: draft.locations.map((l) => (l.tableId === table.id ? { ...l, tableId: undefined } : l)) });
                        setSelTable(null);
                      }}
                    >
                      xóa bảng
                    </button>
                  </div>
                  {table.entries.map((e, i) => (
                    <div key={`${table.id}-${i}`} className="tp-entry">
                      <div className="tp-row">
                        <input type="number" className="tp-num" value={e.min} onChange={(ev) => upEntry(table, i, { min: Number(ev.target.value) || 1 })} title="Từ" />
                        –
                        <input type="number" className="tp-num" value={e.max} onChange={(ev) => upEntry(table, i, { max: Number(ev.target.value) || 1 })} title="Đến" />
                        <span className="tp-spacer" />
                        <button className="link danger" onClick={() => upTable(table.id, { entries: table.entries.filter((_, k) => k !== i) })}>
                          xóa dòng
                        </button>
                      </div>
                      <textarea rows={2} value={e.text} placeholder="Chuyện gì xảy ra (chỉ DM thấy)" onChange={(ev) => upEntry(table, i, { text: ev.target.value })} />
                      <textarea
                        rows={2}
                        defaultValue={monstersText(e.monsters)}
                        placeholder={'Quái, mỗi dòng: số lượng + tên trong bestiary\n4 Wolf\n1d4+1 Ghoul'}
                        onBlur={(ev) => upEntry(table, i, { monsters: parseMonsters(ev.target.value) })}
                      />
                    </div>
                  ))}
                  <button
                    onClick={() => {
                      const next = (table.entries.at(-1)?.max ?? 0) + 1;
                      upTable(table.id, { entries: [...table.entries, { min: Math.min(next, table.die), max: Math.min(next, table.die), text: '' }] });
                    }}
                  >
                    ＋ Thêm dòng
                  </button>
                </div>
              ) : (
                <p className="hint">Chọn hoặc thêm một bảng.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
