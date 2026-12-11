import type { ReactNode } from 'react';

/**
 * The small Markdown subset of the reference notes, rendered as React elements (never raw HTML):
 * paragraphs, `- ` bullets with one nested level, tables, **bold** and *italic*.
 */
/** Turns plain runs of text into nodes (e.g. location codes into buttons); identity when unset. */
export type Decorate = (text: string) => ReactNode;

function inline(text: string, deco?: Decorate): ReactNode[] {
  const d = (t: string) => (deco ? deco(t) : t);
  return text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <b key={i}>{d(part.slice(2, -2))}</b>;
    if (/^\*[^*]+\*$/.test(part)) return <i key={i}>{d(part.slice(1, -1))}</i>;
    return <span key={i}>{d(part)}</span>;
  });
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

export function MiniMarkdown({ text, decorate }: { text: string; decorate?: Decorate }) {
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.trimStart().startsWith('|')) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('|')) rows.push(lines[i++]);
      const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      const [head, ...rest] = body;
      out.push(
        <div className="md-table" key={key++}>
          <table>
            {head && (
              <thead>
                <tr>
                  {cells(head).map((c, j) => (
                    <th key={j}>{inline(c, decorate)}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {rest.map((r, ri) => (
                <tr key={ri}>
                  {cells(r).map((c, j) => (
                    <td key={j}>{inline(c, decorate)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: { text: string; sub: string[] }[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const l = lines[i++];
        const t = l.replace(/^\s*[-*]\s+/, '');
        if (l.length - l.trimStart().length >= 2 && items.length) items[items.length - 1].sub.push(t);
        else items.push({ text: t, sub: [] });
      }
      out.push(
        <ul key={key++}>
          {items.map((it, j) => (
            <li key={j}>
              {inline(it.text, decorate)}
              {it.sub.length > 0 && (
                <ul>
                  {it.sub.map((s, k) => (
                    <li key={k}>{inline(s, decorate)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*[-*]\s+/.test(lines[i]) && !lines[i].trimStart().startsWith('|')) para.push(lines[i++].trim());
    out.push(<p key={key++}>{inline(para.join(' '), decorate)}</p>);
  }
  return <div className="md">{out}</div>;
}
