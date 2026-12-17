import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NPC_CARDS_FILE } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { dmHeaders as headers, useDmCards, type ScenarioJump } from '../dmCards.js';
import { useCardDecorate } from './DmCards.js';
import { ZONE_LIBRARY } from '../campaignData.js';
import { MiniMarkdown, type Decorate } from './MiniMarkdown.js';

/**
 * DM-only side panel with the campaign's scenario: the Markdown chapters the server reads from its
 * SCENARIO_DIR (never bundled, never sent to players). Pick a chapter, jump through its headings,
 * read-aloud blockquotes stand out. Location codes in the text (S1, S4a…) that have read-aloud text
 * somewhere — a zone card on any scene's map, the zone library, or quotes under that location's
 * own heading in the chapter — become small buttons that pop the read-aloud up, so the DM can read
 * it out at the moment the scenario reaches that place.
 */

interface ChapterRef {
  id: string;
  title: string;
}
interface LocInfo {
  code: string;
  name: string;
  /** Read-aloud of the zone card(s) — or the zone library when no map has the card. */
  card: { text: string; from: string }[];
  /** Quotes under the location's own heading in the open chapter (those not already on the card). */
  chapter: string[];
  dmNotes?: string;
}
interface Heading {
  level: number;
  text: string;
  anchor: string;
}

const KEY = 'dnd-table.scenario';

function load(k: string): string {
  try {
    return localStorage.getItem(KEY + k) ?? '';
  } catch {
    return '';
  }
}
function save(k: string, v: string) {
  try {
    localStorage.setItem(KEY + k, v);
  } catch {
    /* private mode */
  }
}

const plain = (s: string) => s.replace(/\*\*|`/g, '').trim();

/** A location heading in a chapter: "### S1. Name" / "#### S4a. Name". */
const LOC_HEADING = /^(#{2,4})\s+(?:\*\*)?([A-Z][A-Za-z]{0,3}-?[0-9]+[a-z]?(?:-[A-Z]+)?|[A-Z]{2,5}(?:-[A-Z]{2})?)\.\s+(.+)$/;

/** Read-aloud quotes written under each location's own heading, until the next heading of the same or higher level. */
function chapterQuotes(md: string): Map<string, { name: string; quotes: string[] }> {
  const out = new Map<string, { name: string; quotes: string[] }>();
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let cur: { code: string; level: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const h = /^(#{1,4})\s+(.+)$/.exec(lines[i]);
    if (h) {
      const loc = LOC_HEADING.exec(lines[i]);
      if (loc) {
        cur = { code: loc[2], level: loc[1].length };
        if (!out.has(loc[2])) out.set(loc[2], { name: plain(loc[3]), quotes: [] });
      } else if (cur && h[1].length <= cur.level) cur = null;
      continue;
    }
    if (cur && /^\s*>/.test(lines[i])) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      i--;
      out.get(cur.code)!.quotes.push(q.join('\n'));
    }
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Split a chapter into headings / read-aloud quotes / other Markdown. */
function render(md: string, onHeading: (h: Heading) => void, decorate?: Decorate, locOf?: (line: string) => ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let buf: string[] = [];
  let key = 0;
  let n = 0;
  const flush = () => {
    const text = buf.join('\n').replace(/`([^`]+)`/g, '$1');
    buf = [];
    if (text.trim()) out.push(<MiniMarkdown key={key++} text={text} decorate={decorate} />);
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = /^(#{1,4})\s+(.+)$/.exec(line);
    if (h) {
      flush();
      const level = h[1].length;
      const text = plain(h[2]);
      const anchor = `sc-h-${n++}`;
      onHeading({ level, text, anchor });
      const Tag = (['h2', 'h2', 'h3', 'h4'] as const)[level - 1];
      out.push(
        <Tag key={key++} id={anchor} className={`sc-h sc-h${level}`}>
          {text}
          {locOf?.(line)}
        </Tag>,
      );
      continue;
    }
    if (/^\s*>/.test(line)) {
      flush();
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      i--;
      out.push(
        <blockquote key={key++} className="zone-readaloud sc-quote">
          <MiniMarkdown text={q.join('\n')} decorate={decorate} />
        </blockquote>,
      );
      continue;
    }
    if (/^\s*-{3,}\s*$/.test(line)) {
      flush();
      out.push(<hr key={key++} />);
      continue;
    }
    buf.push(line);
  }
  flush();
  return out;
}

/** The last card link followed: reopening the panel must not jump again. */
let lastJump: ScenarioJump | null = null;

export function ScenarioPanel({ onClose }: { onClose: () => void }) {
  const [chapters, setChapters] = useState<ChapterRef[] | null>(null);
  const [error, setError] = useState('');
  const [id, setId] = useState(() => load('.chapter'));
  const { jump: jumpReq } = useDmCards();
  const pendingJump = useRef<ScenarioJump | null>(null); // asked for, not scrolled to yet
  const fetchNo = useRef(0); // only the newest chapter request may fill the page
  const cardDeco = useCardDecorate();
  const [text, setText] = useState<string | null>(null);
  const [showToc, setShowToc] = useState(true);
  const bodyRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const [loc, setLoc] = useState<string | null>(null);
  const scenes = useStore((s) => s.room?.scenes);
  const [width, setWidth] = useState(() => {
    const w = Number(load('.w'));
    return w >= 280 && w <= 1000 ? w : 480;
  });

  useEffect(() => {
    fetch('/scenario', { headers: headers() })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as { files?: ChapterRef[]; error?: string } | null;
        if (!r.ok) throw new Error(j?.error ?? `Lỗi ${r.status}`);
        if (!Array.isArray(j?.files)) throw new Error('Server chưa hỗ trợ kịch bản (cần khởi động lại server)');
        return { files: j.files.filter((f) => f.id !== NPC_CARDS_FILE) };
      })
      .then((j) => {
        setChapters(j.files);
        setId((cur) => (j.files.some((f) => f.id === cur) ? cur : (j.files[0]?.id ?? '')));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  function reload() {
    if (!id) return;
    setText(null);
    const no = ++fetchNo.current;
    fetch(`/scenario/${encodeURIComponent(id)}`, { headers: headers() })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Lỗi ${r.status}`);
        return r.text();
      })
      .then((t) => {
        if (no !== fetchNo.current) return;
        setText(t);
        setError('');
        const top = Number(load(`.scroll.${id}`));
        requestAnimationFrame(() => {
          if (takeJump(id)) return;
          if (bodyRef.current) bodyRef.current.scrollTop = top || 0;
        });
      })
      .catch((e: Error) => no === fetchNo.current && setError(e.message));
  }
  useEffect(() => {
    if (!id) return;
    save('.chapter', id);
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // a card's "named in the scenario" link: scroll now if that chapter is on screen; otherwise switch
  // to it, and the load above scrolls there instead of restoring the last read position
  useEffect(() => {
    if (!jumpReq || !chapters || jumpReq === lastJump) return;
    lastJump = jumpReq;
    pendingJump.current = jumpReq;
    if (jumpReq.chapter !== id) setId(jumpReq.chapter);
    else if (text != null) takeJump(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpReq, chapters]);
  function takeJump(chapter: string): boolean {
    const j = pendingJump.current;
    if (!j || j.chapter !== chapter) return false;
    pendingJump.current = null;
    jump(`sc-h-${Math.max(0, j.headingIndex)}`);
    return true;
  }

  // every place with read-aloud text, by code: the map's zone cards first (the DM may have edited
  // them), then the zone library, plus quotes under the location's heading in this chapter
  const quotes = useMemo(() => (text == null ? new Map<string, { name: string; quotes: string[] }>() : chapterQuotes(text)), [text]);
  const places = useMemo(() => {
    const m = new Map<string, LocInfo>();
    const get = (code: string) => {
      let e = m.get(code);
      if (!e) m.set(code, (e = { code, name: '', card: [], chapter: [] }));
      return e;
    };
    for (const sc of scenes ?? [])
      for (const z of sc.zones ?? []) {
        if (!z.code) continue;
        const e = get(z.code);
        e.name ||= z.name;
        if (z.readAloud?.trim() && !e.card.some((c) => c.text === z.readAloud!.trim())) e.card.push({ text: z.readAloud.trim(), from: `thẻ trên bản đồ · ${sc.name}` });
        if (!e.dmNotes && z.dmNotes?.trim()) e.dmNotes = z.dmNotes.trim();
      }
    for (const z of ZONE_LIBRARY) {
      const e = get(z.code);
      e.name ||= z.name;
      if (!e.card.length && z.readAloud?.trim()) e.card.push({ text: z.readAloud.trim(), from: 'thư viện địa điểm' });
      if (!e.dmNotes && z.dmNotes?.trim()) e.dmNotes = z.dmNotes.trim();
    }
    for (const [code, q] of quotes) {
      const e = get(code);
      e.name ||= q.name;
      e.chapter = q.quotes.filter((t) => !e.card.some((c) => c.text === t.trim()));
    }
    for (const [code, e] of m) if (!e.card.length && !e.chapter.length) m.delete(code);
    return m;
  }, [scenes, quotes]);

  const decorate = useMemo<Decorate | undefined>(() => {
    if (!places.size) return cardDeco;
    const codes = [...places.keys()].sort((a, b) => b.length - a.length).map(escapeRe);
    const re = new RegExp(`(?<![\\w-])(${codes.join('|')})(?![\\w-]|\\.\\d)`, 'g');
    return (t: string) => {
      const parts = t.split(re);
      if (parts.length === 1) return cardDeco ? cardDeco(t) : t;
      return parts.map((p, i) =>
        i % 2 ? (
          <button key={i} className="sc-loc" title={`Đọc to: ${places.get(p)?.name ?? p}`} onClick={() => setLoc(p)}>
            {p}
          </button>
        ) : (
          <Fragment key={i}>{cardDeco ? cardDeco(p) : p}</Fragment>
        ),
      );
    };
  }, [places, cardDeco]);
  const locOf = useMemo(
    () => (line: string) => {
      const m = LOC_HEADING.exec(line);
      if (!m || !places.has(m[2])) return null;
      return (
        <button className="sc-loc sc-loc-h" title="Mở phần đọc to của địa điểm này" onClick={() => setLoc(m[2])}>
          📢 Đọc to
        </button>
      );
    },
    [places],
  );

  const { nodes, toc } = useMemo(() => {
    const hs: Heading[] = [];
    const nodes = text == null ? [] : render(text, (h) => hs.push(h), decorate, locOf);
    return { nodes, toc: hs.filter((h) => h.level >= 2 && h.level <= 3) };
  }, [text, decorate, locOf]);

  function jump(anchor: string) {
    const el = bodyRef.current?.querySelector(`#${anchor}`) as HTMLElement | null;
    if (el && bodyRef.current) bodyRef.current.scrollTop = el.offsetTop - 8;
  }

  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    let lastW = width;
    const move = (ev: PointerEvent) => {
      lastW = Math.max(280, Math.min(1000, startW + (ev.clientX - startX)));
      setWidth(lastW);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      save('.w', String(lastW));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <aside className="reference-panel scenario-panel" style={{ width }} ref={asideRef}>
      <div className="rp-resize" onPointerDown={startResize} title="Kéo để đổi cỡ" />
      <div className="rp-tabs sc-bar">
        <select value={id} onChange={(e) => setId(e.target.value)} title="Chọn chương" disabled={!chapters?.length}>
          {(chapters ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <button className={showToc ? 'on' : ''} onClick={() => setShowToc((v) => !v)} title="Mục lục chương">
          ☰
        </button>
        <button onClick={reload} title="Tải lại (sau khi sửa file kịch bản)">
          ⟳
        </button>
        <button className="link" onClick={onClose} title="Đóng">
          ✕
        </button>
      </div>
      {error && <div className="rp-empty">⚠ {error}</div>}
      {chapters && !chapters.length && !error && (
        <div className="rp-empty">
          <p>Chưa có chương nào.</p>
          <p className="hint">Đặt SCENARIO_DIR trong server/.env trỏ tới thư mục chứa các file .md của kịch bản.</p>
        </div>
      )}
      {showToc && toc.length > 0 && (
        <nav className="sc-toc">
          {toc.map((h) => (
            <button key={h.anchor} className={`link sc-toc-${h.level}`} onClick={() => jump(h.anchor)}>
              {h.text}
            </button>
          ))}
        </nav>
      )}
      <div
        className="sc-body"
        ref={bodyRef}
        onScroll={(e) => id && save(`.scroll.${id}`, String(Math.round(e.currentTarget.scrollTop)))}
      >
        {text == null && !error && chapters?.length ? <p className="hint">Đang tải…</p> : nodes}
      </div>
      {loc && places.get(loc) && <ReadAloudPopup info={places.get(loc)!} anchor={asideRef.current} onClose={() => setLoc(null)} />}
    </aside>
  );
}

/** Floating card beside the scenario panel with a place's read-aloud text, big and easy to read out. */
function ReadAloudPopup({ info, anchor, onClose }: { info: LocInfo; anchor: HTMLElement | null; onClose: () => void }) {
  const [notes, setNotes] = useState(false);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const r = anchor?.getBoundingClientRect();
  const left = r ? Math.min(r.right + 12, window.innerWidth - 440) : 80;
  const top = r ? r.top : 70;
  return createPortal(
    <div className="ra-pop" style={{ left: Math.max(8, left), top }} role="dialog" aria-label={`Đọc to: ${info.name}`}>
      <div className="ra-head">
        <span className="ra-code">{info.code}</span>
        <strong>{info.name}</strong>
        <button className="link" onClick={onClose} title="Đóng (Esc)">
          ✕
        </button>
      </div>
      <div className="ra-body">
        {info.card.map((c, i) => (
          <figure key={`c${i}`} className="ra-block">
            <blockquote className="zone-readaloud ra-text">
              <MiniMarkdown text={c.text} />
            </blockquote>
            <figcaption>{c.from}</figcaption>
          </figure>
        ))}
        {info.chapter.map((t, i) => (
          <figure key={`q${i}`} className="ra-block">
            <blockquote className="zone-readaloud ra-text">
              <MiniMarkdown text={t} />
            </blockquote>
            <figcaption>trong chương đang mở</figcaption>
          </figure>
        ))}
        {info.dmNotes && (
          <div className="ra-notes">
            <button className="link" onClick={() => setNotes((v) => !v)}>
              {notes ? '▾' : '▸'} Ghi chú DM
            </button>
            {notes && <MiniMarkdown text={info.dmNotes} />}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
