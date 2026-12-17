/**
 * DM cheat-sheet cards (NPCs, factions), written by the DM as one Markdown file kept with the
 * scenario: `## ` starts a group, `### ` a card, an optional `Gọi: a, b` line lists the names that
 * stand for the card (in token labels and in running text); everything else is the card's body.
 */
export interface NpcCard {
  id: string;
  name: string;
  group: string;
  aliases: string[];
  /** Markdown */
  body: string;
}

/** The file's name inside the scenario folder. Not a chapter: the scenario panel leaves it out. */
export const NPC_CARDS_FILE = 'npc-the.md';

/** Lower-case, no Vietnamese accents: "Örn" → "orn", "Đội" → "doi". */
export const foldName = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseNpcCards(md: string): NpcCard[] {
  const out: NpcCard[] = [];
  let group = '';
  let cur: NpcCard | null = null;
  for (const line of md.normalize('NFC').replace(/\r\n/g, '\n').split('\n')) {
    const h3 = /^###\s+(.+)$/.exec(line);
    const h2 = h3 ? null : /^##\s+(.+)$/.exec(line);
    if (h2) {
      group = h2[1].trim();
      cur = null;
    } else if (h3) {
      const name = h3[1].trim();
      const base = foldName(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      let id = base || 'card';
      for (let n = 2; out.some((c) => c.id === id); n++) id = `${base}-${n}`;
      cur = { id, name, group, aliases: [name], body: '' };
      out.push(cur);
    } else if (cur) {
      const call = /^Gọi:\s*(.+)$/.exec(line);
      if (call && !cur.body.trim())
        cur.aliases = [...new Set([cur.name, ...call[1].split(',').map((s) => s.trim()).filter(Boolean)])];
      else cur.body += line + '\n';
    }
  }
  for (const c of out) c.body = c.body.trim();
  return out;
}

/** Every name of these cards as whole words, longest first; null when there is none. One capture group. */
export function cardNamesRegex(cards: NpcCard[]): RegExp | null {
  const names = [...new Set(cards.flatMap((c) => c.aliases))].sort((a, b) => b.length - a.length);
  return names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${names.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'gu') : null;
}

export const cardByAlias = (cards: NpcCard[], alias: string): NpcCard | undefined => cards.find((c) => c.aliases.includes(alias));

/** The card a token's label / statblock name points at (accents and case ignored, longest name wins). */
export function cardForLabels(cards: NpcCard[], ...labels: (string | undefined)[]): NpcCard | undefined {
  for (const label of labels) {
    if (!label) continue;
    const hay = foldName(label);
    let best: { card: NpcCard; len: number } | undefined;
    for (const card of cards)
      for (const a of card.aliases) {
        const f = foldName(a);
        if (f.length > (best?.len ?? 0) && new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(f)}(?![\\p{L}\\p{N}])`, 'u').test(hay)) best = { card, len: f.length };
      }
    if (best) return best.card;
  }
  return undefined;
}

export interface CardMention {
  /** Index of the heading among the chapter's `#`–`####` headings (the scenario panel's anchors); -1 = before any. */
  headingIndex: number;
  heading: string;
  count: number;
  /** First line naming the card under that heading, without Markdown marks. */
  text: string;
}

/** Where a chapter names this card, one entry per heading. */
export function cardMentions(md: string, card: NpcCard): CardMention[] {
  const re = cardNamesRegex([card]);
  if (!re) return [];
  const out: CardMention[] = [];
  let headingIndex = -1;
  let heading = '';
  for (const line of md.normalize('NFC').replace(/\r\n/g, '\n').split('\n')) {
    const h = /^(#{1,4})\s+(.+)$/.exec(line);
    if (h) {
      headingIndex++;
      heading = h[2].replace(/\*\*|`/g, '').trim();
    }
    const hits = line.match(re)?.length ?? 0;
    if (!hits) continue;
    const last = out[out.length - 1];
    if (last && last.headingIndex === headingIndex) last.count += hits;
    else out.push({ headingIndex, heading, count: hits, text: h ? '' : line.replace(/\*\*|`|^\s*(?:[-*>]|\d+\.)\s+/g, '').replace(/^\||\|$/g, '').trim() });
  }
  return out;
}
