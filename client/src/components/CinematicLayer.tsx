import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TRAVEL_MODE_VI, type Cinematic, type EncounterResult, type TravelMode } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { ambushStinger, arriveChime, restSound, travelLoop } from '../cineSound.js';

type Travel = Extract<Cinematic, { kind: 'travel' }>;
type Rest = Extract<Cinematic, { kind: 'rest' }>;

/** A cinematic older than its length plus this (someone joining late, a lost end message) isn't shown. */
const STALE_MS = 60_000;
/** The DM's table holds on the destination this long before it ends the journey for everyone. */
const ARRIVE_HOLD_MS = 1600;
const MODE_ICON: Record<TravelMode, string> = { walk: '🚶', carriage: '🐎', boat: '⛵', other: '🧭' };

/**
 * The table's full-screen animations (shared/travel.ts): a party rest (night sky or a campfire hour) and
 * a journey drawn on the city map (or on parchment for places off the map), with the party's marker
 * walking the route. Every client times the animation from the moment it received it, so clock skew
 * between machines doesn't matter. The DM gets the controls: roll a random encounter on the way, place
 * the monsters it finds, carry on, arrive now. Lives inside the battle map like the moon rise, so the
 * recording window (never DM) shows it too.
 */
function CinematicLayerImpl() {
  const c = useStore((s) => s.room?.cinematic ?? null);
  if (!c) return null;
  // on <body>, not inside the map, so the show covers the HUD and the floating sheet / dice panels
  return createPortal(c.kind === 'rest' ? <RestShow key={c.id} c={c} /> : <TravelShow key={c.id} c={c} />, document.body);
}

/** Local receipt time of this cinematic (per `key`), and whether it is too old to play. */
function useReceived(key: string, startedAt: number, durationMs: number): { at: number; stale: boolean } {
  return useMemo(() => {
    const now = Date.now();
    return { at: now, stale: now - startedAt > durationMs + STALE_MS };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

function RestShow({ c }: { c: Rest }) {
  const isDm = useStore((s) => s.isDm());
  const send = useStore((s) => s.send);
  const { stale } = useReceived(c.id, c.startedAt, c.durationMs);
  const [done, setDone] = useState(stale);
  // campfire / night / dawn for as long as the show runs (not for a show that was already over)
  useEffect(() => (stale ? undefined : restSound(c.rest, c.durationMs)), [stale, c.rest, c.durationMs]);
  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(() => {
      setDone(true);
      if (isDm) send({ t: 'cinematicEnd' });
    }, c.durationMs);
    return () => window.clearTimeout(t);
  }, [done, c.durationMs, isDm, send]);
  if (done) return null;
  const long = c.rest === 'long';
  return (
    <div className={`cine cine-rest ${long ? 'long' : 'short'}`} style={{ ['--cine-ms' as string]: `${c.durationMs}ms` }} aria-live="polite">
      <div className="cine-rest-sky" />
      {long && (
        <>
          <div className="cine-rest-stars" />
          <div className="cine-rest-moon" />
          <div className="cine-rest-dawn" />
        </>
      )}
      <div className="cine-rest-fire">
        <span className="flame f1" />
        <span className="flame f2" />
        <span className="flame f3" />
        <span className="logs" />
      </div>
      <div className="cine-rest-clock">
        <span className="hand" />
      </div>
      <div className="cine-title">
        <span>{long ? '🌙 Nghỉ dài' : '☕ Nghỉ ngắn'}</span>
        <small>{long ? '8 giờ trôi qua… trời đã sáng' : '1 giờ trôi qua'}</small>
      </div>
    </div>
  );
}

/** Point on the route (a gentle quadratic curve from a to b) at t ∈ 0..1. */
function routeAt(a: { x: number; y: number }, b: { x: number; y: number }, ctl: { x: number; y: number }, t: number) {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * ctl.x + t * t * b.x, y: u * u * a.y + 2 * u * t * ctl.y + t * t * b.y };
}

function TravelShow({ c }: { c: Travel }) {
  const isDm = useStore((s) => s.isDm());
  const send = useStore((s) => s.send);
  const { stale } = useReceived(c.id, c.startedAt, c.durationMs + (c.pausedAt !== undefined ? 3_600_000 : 0));
  // restart the local clock on every resume (seq) from the server's `base`
  const clock = useRef({ seq: -1, at: 0 });
  if (clock.current.seq !== c.seq) clock.current = { seq: c.seq, at: Date.now() };
  const progressNow = () => (c.pausedAt !== undefined ? c.pausedAt : Math.min(1, c.base + (Date.now() - clock.current.at) / c.durationMs));
  const [p, setP] = useState(progressNow);
  const [size, setSize] = useState({ w: 1414, h: 1000 });

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = progressNow();
      setP(v);
      if (v < 1 && c.pausedAt === undefined) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.seq, c.pausedAt]);

  // the DM's table ends the journey once the party gets there — on a timer, not the animation frames,
  // which stop while the DM's tab is in the background
  useEffect(() => {
    if (!isDm || c.pausedAt !== undefined) return;
    const left = (1 - c.base) * c.durationMs - (Date.now() - clock.current.at);
    const t = window.setTimeout(() => send({ t: 'cinematicEnd', arrive: true }), Math.max(0, left) + ARRIVE_HOLD_MS);
    return () => window.clearTimeout(t);
  }, [isDm, c.seq, c.pausedAt, c.base, c.durationMs, send]);

  const stopped = c.pausedAt !== undefined && !!c.encounter?.hit;
  const arrived = p >= 1 && !stopped;
  const moving = !stale && c.pausedAt === undefined && !arrived;
  // footsteps / hooves / oars while the party moves; a stinger when stopped; a bell on arrival
  useEffect(() => (moving ? travelLoop(c.mode) : undefined), [moving, c.mode, c.seq]);
  useEffect(() => {
    if (!stale && stopped) ambushStinger();
  }, [stale, stopped, c.encounter?.at]);
  useEffect(() => {
    if (!stale && arrived) arriveChime();
  }, [stale, arrived]);

  if (stale) return null;

  const W = c.onMap ? size.w : 1000;
  const H = c.onMap ? size.h : 600;
  const a = c.onMap && c.from?.x !== undefined ? { x: c.from.x * W, y: (c.from.y ?? 0) * H } : { x: 0.15 * W, y: 0.66 * H };
  const b = c.onMap && c.to.x !== undefined ? { x: c.to.x * W, y: (c.to.y ?? 0) * H } : { x: 0.85 * W, y: 0.34 * H };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ctl = { x: (a.x + b.x) / 2 - dy * 0.18, y: (a.y + b.y) / 2 + dx * 0.18 };
  const at = routeAt(a, b, ctl, p);
  const d = `M ${a.x} ${a.y} Q ${ctl.x} ${ctl.y} ${b.x} ${b.y}`;
  const r = Math.max(W, H) / 90;
  const label = (x: number, y: number, text: string, cls: string) => (
    <g className={`cine-pin ${cls}`} transform={`translate(${x} ${y})`}>
      <circle r={r * 0.9} />
      <text y={-r * 1.8} fontSize={r * 2.1} textAnchor="middle">
        {text}
      </text>
    </g>
  );

  return (
    <div className={`cine cine-travel ${c.onMap ? 'on-map' : 'parchment'} ${stopped ? 'stopped' : ''}`} aria-live="polite">
      <div className="cine-travel-frame">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="cine-travel-svg">
          {c.onMap && c.mapUrl ? (
            <image
              href={c.mapUrl}
              x={0}
              y={0}
              width={W}
              height={H}
              onLoad={(e) => {
                const img = new Image();
                img.onload = () => img.naturalWidth && setSize({ w: img.naturalWidth, h: img.naturalHeight });
                img.src = (e.currentTarget as SVGImageElement).href.baseVal;
              }}
            />
          ) : (
            <rect x={0} y={0} width={W} height={H} className="cine-parchment" />
          )}
          <path d={d} className="cine-route-bg" strokeWidth={r * 0.55} />
          <path d={d} className="cine-route" pathLength={1} strokeDasharray={`${p} 1`} strokeWidth={r * 0.55} />
          {label(a.x, a.y, c.from?.name ?? 'Khởi hành', 'from')}
          {label(b.x, b.y, c.to.name, 'to')}
          <g className="cine-party" transform={`translate(${at.x} ${at.y})`}>
            <circle r={r * 1.6} />
            <text fontSize={r * 2} textAnchor="middle" dominantBaseline="central">
              {stopped ? '⚠' : MODE_ICON[c.mode]}
            </text>
          </g>
        </svg>
      </div>
      <div className="cine-title travel">
        <span>{arrived ? `📍 ${c.to.name}` : `${c.from ? `${c.from.name} → ` : '→ '}${c.to.name}`}</span>
        <small>
          {arrived ? 'Đã tới nơi' : `${TRAVEL_MODE_VI[c.mode]}${c.hours > 0 ? ` · ${fmtHours(c.hours)}` : ''}`}
        </small>
      </div>
      {stopped && <div className="cine-ambush">{c.encounter?.publicText || '⚠ Bị chặn đường!'}</div>}
      {isDm && <TravelDmBar c={c} stopped={!!stopped} arrived={arrived} />}
    </div>
  );
}

const fmtHours = (h: number) => (h >= 24 ? `${Math.round((h / 24) * 10) / 10} ngày` : h >= 1 ? `${Math.round(h * 10) / 10} giờ` : `${Math.round(h * 60)} phút`);

function TravelDmBar({ c, stopped, arrived }: { c: Travel; stopped: boolean; arrived: boolean }) {
  const send = useStore((s) => s.send);
  const travel = useStore((s) => s.room?.travel);
  const tables = travel?.tables ?? [];
  const defaultTable = travel?.locations.find((l) => l.id === c.toId)?.tableId ?? tables[0]?.id ?? '';
  const [tableId, setTableId] = useState(defaultTable);
  const missed = c.encounter && !c.encounter.hit;
  if (arrived) return null;
  return (
    <div className="cine-dm" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      {stopped && c.encounter?.detail ? (
        <EncounterDetail detail={c.encounter.detail} />
      ) : (
        <div className="cine-dm-row">
          <select value={tableId} onChange={(e) => setTableId(e.target.value)} disabled={!tables.length} title="Bảng random encounter">
            {!tables.length && <option value="">(chưa có bảng encounter)</option>}
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (d{t.die}
                {t.chance < 100 ? `, ${t.chance}%` : ''})
              </option>
            ))}
          </select>
          <button disabled={!tableId} onClick={() => send({ t: 'travelEncounter', tableId })} title="Roll trên bảng (chỉ DM thấy kết quả; trúng thì cả nhóm dừng lại)">
            🎲 Roll encounter
          </button>
          {missed && <span className="hint">không có gì</span>}
        </div>
      )}
      <div className="cine-dm-row">
        {stopped ? (
          <>
            <button onClick={() => placeMonsters(c.encounter?.detail)} title="Đặt quái lên bản đồ hiện tại (ẩn với người chơi) rồi tắt hoạt ảnh">
              👹 Đặt quái lên bản đồ
            </button>
            <button onClick={() => send({ t: 'travelResume' })}>Bỏ qua, đi tiếp</button>
          </>
        ) : (
          <button onClick={() => send({ t: 'cinematicEnd', arrive: true })} title="Tới nơi ngay (chuyển sang cảnh của điểm đến nếu có)">
            ⏭ Tới nơi
          </button>
        )}
        <button className="link" onClick={() => send({ t: 'cinematicEnd' })} title="Tắt hoạt ảnh, không chuyển cảnh">
          ✕ Tắt
        </button>
      </div>
    </div>
  );
}

function EncounterDetail({ detail }: { detail: EncounterResult }) {
  return (
    <div className="cine-enc">
      <b>
        {detail.tableName}
        {detail.roll !== undefined ? ` · ${detail.roll}` : ''}
      </b>
      <p>{detail.text}</p>
      {!!detail.monsters?.length && (
        <ul>
          {detail.monsters.map((m, i) => (
            <li key={i}>
              {m.count}× {m.name}
              {!m.statblockId && !findStatblock(m.name) && <span className="hint"> (không có trong bestiary)</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function findStatblock(name: string, id?: string) {
  const list = useStore.getState().room?.bestiary ?? [];
  const n = name.trim().toLowerCase();
  return (id && list.find((s) => s.id === id)) || list.find((s) => s.name.trim().toLowerCase() === n);
}

/** Spawn the encounter's monsters (hidden) in a loose cluster at the map's middle, then end the show. */
function placeMonsters(detail: EncounterResult | undefined) {
  const { send, room } = useStore.getState();
  const map = room?.map;
  const cx = Math.floor((map?.cols ?? 20) / 2);
  const cy = Math.floor((map?.rows ?? 20) / 2);
  let i = 0;
  const missing: string[] = [];
  for (const m of detail?.monsters ?? []) {
    const sb = findStatblock(m.name, m.statblockId);
    if (!sb) {
      missing.push(m.name);
      continue;
    }
    for (let k = 0; k < m.count; k++, i++) {
      send({ t: 'spawnStatblock', id: sb.id, x: cx - 2 + (i % 4), y: cy - 1 + Math.floor(i / 4), rollHp: true, hidden: true });
    }
  }
  send({ t: 'cinematicEnd' });
  if (missing.length) window.alert(`Không tìm thấy trong bestiary: ${missing.join(', ')} — đặt tay nhé.`);
}

export const CinematicLayer = memo(CinematicLayerImpl);
