/**
 * Split a feature's description into the part about each of its options (buttons / pickable
 * choices) and the part that is common to all of them, so the sheet can show the common part in
 * the row and each option's own rules in a pop-up on its chip.
 *
 * An option's text starts where a sentence opens with its name followed by a colon, optionally with a parenthesis in
 * between ("Option A (bonus action): …"), and runs to the next option's start. After the last option, a
 * trailing "App: …" note stays with the common part.
 */
export interface OptionTextSplit {
  /** Description minus every option's text (may be empty). */
  rest: string;
  /** Option label → its own text, only for labels found in the description. */
  byLabel: Record<string, string>;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Names an option may go by in prose: its label, the label without a trailing "(…)", the part
 *  before a ":" (button labels like "Name: what it does"). */
function namesOf(label: string): string[] {
  const out = new Set<string>([label.trim()]);
  out.add(label.replace(/\s*\([^)]*\)\s*$/, '').trim());
  out.add(label.split(':')[0].trim());
  return [...out].filter((n) => n.length >= 3);
}

export function splitOptionText(description: string, labels: string[]): OptionTextSplit {
  const hits: { label: string; start: number }[] = [];
  for (const label of labels) {
    let best = -1;
    for (const name of namesOf(label)) {
      // name at a sentence start (text start, or after ". " / "; "), then optional "(…)", then ":"
      const re = new RegExp(`(^|[.;]\\s+)(${escapeRe(name)})(\\s*\\([^)]*\\))?\\s*:`, 'u');
      const m = re.exec(description);
      if (m) {
        const at = m.index + m[1].length;
        if (best < 0 || at < best) best = at;
      }
    }
    if (best >= 0 && !hits.some((h) => h.start === best)) hits.push({ label, start: best });
  }
  if (!hits.length) return { rest: description, byLabel: {} };
  hits.sort((a, b) => a.start - b.start);
  const byLabel: Record<string, string> = {};
  const cut: [number, number][] = [];
  hits.forEach((h, i) => {
    let end = i + 1 < hits.length ? hits[i + 1].start : description.length;
    if (i + 1 === hits.length) {
      const app = description.slice(h.start).search(/\sApp:/);
      if (app >= 0) end = h.start + app;
    }
    byLabel[h.label] = description.slice(h.start, end).trim();
    cut.push([h.start, end]);
  });
  let rest = '';
  let at = 0;
  for (const [s, e] of cut) {
    rest += description.slice(at, s);
    at = e;
  }
  rest += description.slice(at);
  return { rest: rest.replace(/\s{2,}/g, ' ').trim(), byLabel };
}
