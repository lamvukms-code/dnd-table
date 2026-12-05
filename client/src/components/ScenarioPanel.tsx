import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { storedCredentials } from '../store.js';
import { MiniMarkdown } from './MiniMarkdown.js';

/**
 * DM-only side panel with the campaign's scenario: the Markdown chapters the server reads from its
 * SCENARIO_DIR (never bundled, never sent to players). Pick a chapter, jump through its headings,
 * read-aloud blockquotes stand out.
 */

interface ChapterRef {
  id: string;
  title: string;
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

function headers(): Record<string, string> {
  const c = storedCredentials();
  return { 'x-participant-id': c.participantId ?? '', 'x-participant-secret': c.secret ?? '' };
}

const plain = (s: string) => s.replace(/\*\*|`/g, '').trim();

/** Split a chapter into headings / read-aloud quotes / other Markdown. */
function render(md: string, onHeading: (h: Heading) => void): ReactNode[] {
  const out: ReactNode[] = [];
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let buf: string[] = [];
  let key = 0;
  let n = 0;
  const flush = () => {
    const text = buf.join('\n').replace(/`([^`]+)`/g, '$1');
    buf = [];
    if (text.trim()) out.push(<MiniMarkdown key={key++} text={text} />);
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
          <MiniMarkdown text={q.join('\n')} />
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

export function ScenarioPanel({ onClose }: { onClose: () => void }) {
  const [chapters, setChapters] = useState<ChapterRef[] | null>(null);
  const [error, setError] = useState('');
  const [id, setId] = useState(() => load('.chapter'));
  const [text, setText] = useState<string | null>(null);
  const [showToc, setShowToc] = useState(true);
  const bodyRef = useRef<HTMLDivElement>(null);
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
        return { files: j.files };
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
    fetch(`/scenario/${encodeURIComponent(id)}`, { headers: headers() })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Lỗi ${r.status}`);
        return r.text();
      })
      .then((t) => {
        setText(t);
        setError('');
        const top = Number(load(`.scroll.${id}`));
        requestAnimationFrame(() => bodyRef.current && (bodyRef.current.scrollTop = top || 0));
      })
      .catch((e: Error) => setError(e.message));
  }
  useEffect(() => {
    if (!id) return;
    save('.chapter', id);
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const { nodes, toc } = useMemo(() => {
    const hs: Heading[] = [];
    const nodes = text == null ? [] : render(text, (h) => hs.push(h));
    return { nodes, toc: hs.filter((h) => h.level >= 2 && h.level <= 3) };
  }, [text]);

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
    <aside className="reference-panel scenario-panel" style={{ width }}>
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
    </aside>
  );
}
