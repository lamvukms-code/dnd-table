import { Fragment, memo, useEffect, useRef, useState } from 'react';
import { useStore } from '../store.js';
import { MOONS, hasMoonTable, moonByKey, rollMoon, type MoonDef } from '../moons.js';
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

/** Top-bar chip for the moon(s) in the sky; opens the moon card. The DM picks / rolls / sets them. */
function MoonChipImpl() {
  const sky = useStore((s) => s.room?.moon ?? null);
  const sky2 = useStore((s) => s.room?.moon2 ?? null);
  const isDm = useStore((s) => s.isDm());
  const send = useStore((s) => s.send);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const moon = moonByKey(sky?.key);
  const moon2 = moon ? moonByKey(sky2?.key) : undefined;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  if (!MOONS.length || (!isDm && !sky)) return null;
  const peek = moonByKey(preview);
  const shown = peek ? [peek] : [moon, moon2].filter((m): m is MoonDef => !!m);
  const raise = (m: MoonDef | null, slot?: 2) => {
    send({ t: 'setMoon', moon: m ? { key: m.key, name: m.name } : null, ...(slot ? { slot } : {}) });
    setPreview(null);
  };
  const up = [moon?.key, moon2?.key].filter((k): k is string => !!k);
  const table = hasMoonTable();
  const roll = (slot?: 2) => {
    const r = rollMoon(up);
    if (!r) return;
    const where = slot === 2 ? ` mọc cùng ${moon!.name}` : ' mọc';
    if (window.confirm(`d${r.die} = ${r.roll} → ${r.moon.name}. Cho trăng này${where}?`)) raise(r.moon, slot);
  };

  return (
    <div className="moon-wrap" ref={ref}>
      <button
        className={`moon-chip ${moon ? 'up' : ''}`}
        style={moon?.tint ? { ['--moon' as string]: moon.tint, ['--moon2' as string]: moon2?.tint ?? moon.tint } : undefined}
        title={moon ? `${moon.name}${moon2 ? ` và ${moon2.name}` : ''} — bấm xem` : 'Chưa có Outer Moon — bấm để chọn'}
        onClick={() => setOpen((v) => !v)}
      >
        {moon?.image ? (
          <span className="moon-pair">
            <img src={moon.image} alt="" />
            {moon2?.image && <img src={moon2.image} alt="" />}
          </span>
        ) : (
          <span className="moon-empty">☾</span>
        )}
        <span className="moon-name">{moon ? (moon2 ? `${moon.name} ⚔ ${moon2.name}` : moon.name) : 'Không trăng'}</span>
      </button>
      {open && (
        <div className="moon-pop">
          {!peek && moon2 && <p className="moon-war">⚔ Hai trăng cùng mọc: hai ngoại thần đang đánh nhau.</p>}
          {shown.length ? shown.map((m) => <MoonCard key={m.key} moon={m} isDm={isDm} />) : <p className="hint">Đêm nay không có Outer Moon.</p>}
          {isDm && (
            <div className="moon-dm">
              <div className="moon-grid">
                {MOONS.map((m) => (
                  <button
                    key={m.key}
                    className={`${m.key === moon?.key ? 'on' : ''} ${m.key === moon2?.key ? 'on2' : ''} ${m.key === preview ? 'peek' : ''}`}
                    title={`${m.name}${m.short ? ` — ${m.short}` : ''}`}
                    style={{ ['--moon' as string]: m.tint ?? '#c9b27a' }}
                    onClick={() => setPreview(m.key === preview ? null : m.key)}
                  >
                    {m.image ? <img src={m.image} alt={m.name} /> : m.name}
                  </button>
                ))}
              </div>
              <div className="moon-actions">
                {peek && !up.includes(peek.key) && (
                  <>
                    <button className="primary" onClick={() => raise(peek)}>
                      🌕 Cho {peek.name} mọc{moon ? ` (thay ${moon.name})` : ''}
                    </button>
                    {moon && (
                      <button onClick={() => raise(peek, 2)} title="Hai trăng cùng mọc: hai ngoại thần đang đánh nhau">
                        ⚔ Cho {peek.name} mọc cùng {moon.name}
                        {moon2 ? ` (thay ${moon2.name})` : ''}
                      </button>
                    )}
                  </>
                )}
                <button title={table ? 'Tung d100 theo bảng trăng' : 'Chọn ngẫu nhiên một trăng chưa mọc'} onClick={() => roll()}>
                  🎲 {table ? 'Tung d100' : 'Tung ngẫu nhiên'}
                </button>
                {moon && !moon2 && (
                  <button title="Chọn ngẫu nhiên một trăng mọc cùng" onClick={() => roll(2)}>
                    🎲 Tung trăng thứ hai
                  </button>
                )}
                {moon && <button onClick={() => raise(null)}>🌑 Cho {moon.name} lặn</button>}
                {moon2 && <button onClick={() => raise(null, 2)}>🌑 Cho {moon2.name} lặn</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const MoonChip = memo(MoonChipImpl);
