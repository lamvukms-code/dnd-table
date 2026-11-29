import { Fragment, memo, useEffect, useRef, useState } from 'react';
import { useStore } from '../store.js';
import { MOONS, moonByKey, rollMoon, type MoonDef } from '../moons.js';
import { moonRules, moonWhoMatches, partyMadnessDc } from '@dnd-table/shared';
import { moonSubjectOf } from '../moonClient.js';

/** `**bold**` → <b>; nothing else is interpreted (the text is plain, from local data). */
function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p.replace(/\*(.+?)\*/g, '$1')}</Fragment>))}
    </>
  );
}

function MoonCard({ moon, isDm }: { moon: MoonDef; isDm: boolean }) {
  return (
    <div className="moon-card" style={{ ['--moon' as string]: moon.tint ?? '#c9b27a' }}>
      {moon.image && <img className="moon-art" src={moon.image} alt="" />}
      <div className="moon-text">
        <h3>
          {moon.name}
          {moon.d100 && moon.d100[0] > 0 && (
            <small>
              {' '}
              d100 {moon.d100[0]}–{moon.d100[1]}
            </small>
          )}
        </h3>
        {moon.tagline && <p className="moon-tag">{moon.tagline}</p>}
        <ul>
          {moon.effects
            .filter((e) => isDm || !e.dm)
            .map((e, i) => (
              <li key={i} className={e.dm ? 'dm' : undefined}>
                {e.dm && '🔒 '}
                <Rich text={e.text} />
                {!!e.sub?.length && (
                  <ul>
                    {e.sub.map((s, j) => (
                      <li key={j}>
                        <Rich text={s} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
        </ul>
        {isDm && <MoonReminders moonKey={moon.key} moonName={moon.name} />}
        {moon.pages && <p className="hint">Sách tr. {moon.pages}</p>}
      </div>
    </div>
  );
}

/** DM: what the app applies by itself under this moon, and what to remember (with quick rolls). */
function MoonReminders({ moonKey, moonName }: { moonKey: string; moonName: string }) {
  const rollDice = useStore((s) => s.rollDice);
  const send = useStore((s) => s.send);
  const set = moonRules(moonKey);
  if (!set?.reminders?.length) return null;
  const hourly = set.reminders.filter((r) => r.hourly && r.roll);
  // every hourly travel check of this moon at once (private to the DM)
  const rollHour = async () => {
    for (const r of hourly) await rollDice(`${moonName} · giờ đi đường · ${r.label ?? r.roll}`, r.roll!, { private: true });
  };
  // a madness save for every matching creature on the map (the DM gives the DC)
  const madness = (r: NonNullable<typeof set.reminders>[number]) => {
    const room = useStore.getState().room;
    if (!room || !r.madness) return;
    const ids = room.tokens.filter((t) => !t.hidden && moonWhoMatches(r.madness!.who, moonSubjectOf(t, room))).map((t) => t.id);
    if (!ids.length) return window.alert('Không có sinh vật nào trên bản đồ khớp.');
    // the moon's Madness DC follows the party's average level
    const dc = Number(window.prompt(`${r.madness.label ?? 'Madness'}: ${ids.length} sinh vật. DC save (Madness DC theo cấp trung bình của nhóm)?`, String(partyMadnessDc(room.sheets))));
    if (!dc) return;
    send({ t: 'madnessSave', targetTokenIds: ids, dc, tier: r.madness.tier, label: `${moonName} · ${r.madness.label ?? 'Madness'}` });
  };
  return (
    <div className="moon-remind">
      <h4>
        🔒 Nhắc DM
        {hourly.length > 0 && (
          <button className="link" title="Tung mọi check mỗi giờ đi đường của trăng này (riêng DM)" onClick={() => void rollHour()}>
            ⏱ tung check 1 giờ đi đường
          </button>
        )}
      </h4>
      <ul>
        {set.reminders.map((r, i) => (
          <li key={i} className={r.text.startsWith('Đã tự áp') ? 'auto' : undefined}>
            <Rich text={r.text} />
            {r.madness && (
              <button className="link" title="Bắt save madness cho mọi sinh vật khớp trên bản đồ" onClick={() => madness(r)}>
                🌀 {r.madness.label ?? 'save madness'}
              </button>
            )}
            {r.roll && (
              <button className="link" title={`Tung ${r.roll} (riêng DM)`} onClick={() => void rollDice(`${moonName} · ${r.label ?? r.roll}`, r.roll!, { private: true })}>
                🎲 {r.label ?? r.roll}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Top-bar chip for the moon in the sky; opens the moon card. The DM picks / rolls / sets it. */
function MoonChipImpl() {
  const sky = useStore((s) => s.room?.moon ?? null);
  const isDm = useStore((s) => s.isDm());
  const send = useStore((s) => s.send);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const moon = moonByKey(sky?.key);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  if (!MOONS.length || (!isDm && !sky)) return null;
  const shown = moonByKey(preview) ?? moon;
  const raise = (m: MoonDef | null) => {
    send({ t: 'setMoon', moon: m ? { key: m.key, name: m.name } : null });
    setPreview(null);
  };

  return (
    <div className="moon-wrap" ref={ref}>
      <button
        className={`moon-chip ${moon ? 'up' : ''}`}
        style={moon?.tint ? { ['--moon' as string]: moon.tint } : undefined}
        title={moon ? `${moon.name} — bấm xem hiệu ứng` : 'Chưa có Eldritch Moon — bấm để chọn'}
        onClick={() => setOpen((v) => !v)}
      >
        {moon?.image ? <img src={moon.image} alt="" /> : <span className="moon-empty">☾</span>}
        <span className="moon-name">{moon ? moon.name : 'Không trăng'}</span>
      </button>
      {open && (
        <div className="moon-pop">
          {shown ? <MoonCard moon={shown} isDm={isDm} /> : <p className="hint">Đêm nay không có Eldritch Moon.</p>}
          {isDm && (
            <div className="moon-dm">
              <div className="moon-grid">
                {MOONS.map((m) => (
                  <button
                    key={m.key}
                    className={`${m.key === sky?.key ? 'on' : ''} ${m.key === preview ? 'peek' : ''}`}
                    title={`${m.name}${m.short ? ` — ${m.short}` : ''}`}
                    style={{ ['--moon' as string]: m.tint ?? '#c9b27a' }}
                    onClick={() => setPreview(m.key)}
                  >
                    {m.image ? <img src={m.image} alt={m.name} /> : m.name}
                  </button>
                ))}
              </div>
              <div className="moon-actions">
                {preview && preview !== sky?.key && (
                  <button className="primary" onClick={() => raise(moonByKey(preview) ?? null)}>
                    🌕 Cho {moonByKey(preview)?.name} mọc
                  </button>
                )}
                <button
                  title="Tung d100 theo bảng moon của sách"
                  onClick={() => {
                    const r = rollMoon();
                    if (r && window.confirm(`d100 = ${r.roll} → ${r.moon.name}. Cho trăng này mọc?`)) raise(r.moon);
                  }}
                >
                  🎲 Tung d100
                </button>
                {sky && <button onClick={() => raise(null)}>🌑 Cho trăng lặn</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const MoonChip = memo(MoonChipImpl);
