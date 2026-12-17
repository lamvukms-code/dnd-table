import type { RollLogEntry } from './types.js';

/**
 * A natural 20 or a natural 1 on one d20: the two moments the whole table reacts to. Works out which
 * kind it is for the viewer, from what that viewer's copy of the roll log already shows.
 */
export type NatMood =
  | 'triumph' // a character's 20
  | 'menace' // a creature's 20
  | 'blunder' // a character's 1
  | 'gift' // a creature's 1
  | 'grave'; // a 1 on a death save: nobody laughs

export interface NatMoment {
  id: string;
  natural: 20 | 1;
  mood: NatMood;
  /** Who rolled, when the log says so. */
  who: string;
  /** What for ("Longsword", "cứu DEX"), '' when unclear. */
  what: string;
  line: string;
}

interface Known {
  tokens: { id: string; label: string; controllerId?: string }[];
  sheets: { name: string; tokenId?: string }[];
}

const LINES: Record<NatMood, string[]> = {
  triumph: ['Tuyệt đỉnh!', 'Không thể đẹp hơn!', 'Thần may mắn gật đầu!', 'Cả bàn đứng dậy!'],
  menace: ['Nguy rồi!', 'Chạy đi còn kịp…', 'Không ổn chút nào!', 'Có ai còn máu không?'],
  blunder: ['Ôi thôi xong…', 'Xúc xắc phản chủ!', 'Coi như chưa ai thấy gì nhé', 'Đời mà…', 'Ngã còn đẹp hơn thế'],
  gift: ['Pha xử lý thảm họa!'],
  grave: ['Hơi thở yếu dần…'],
};

/** The natural value of the roll's one d20 (the kept one), or undefined when it isn't such a roll. */
export function naturalD20(entry: RollLogEntry): number | undefined {
  const r = entry.result;
  if (!r) return undefined;
  if (r.d20) return r.d20.natural;
  // saves and death saves rolled by the server carry just the face
  const faces = r.terms?.[0]?.rolls ?? [];
  return /^1d20(?![\d])/.test(r.notation) && faces.length === 1 ? faces[0].value : undefined;
}

export function natMoment(entry: RollLogEntry, known: Known): NatMoment | null {
  const n = naturalD20(entry);
  if (n !== 20 && n !== 1) return null;
  const label = entry.label.replace(/^[^\p{L}\p{N}]+/u, '');
  const save = /→ ([^:→]+): (\p{Lu}{3}) cứu/u.exec(label) ?? /^([^:→]+): (\p{Lu}{3}) (?:cứu|giữ)/u.exec(label);
  const head = /^(.+?)(?: · |: | — )/.exec(label)?.[1];
  const from = known.tokens.find((t) => t.id === entry.fx?.from);
  const named = save?.[1] ?? head ?? '';
  const token = from ?? known.tokens.find((t) => t.label === named);
  const sheet = known.sheets.find((s) => (token ? s.tokenId === token.id : s.name === named));
  // a token nobody plays is the DM's creature; a name we can't place is treated as a character's
  const creature = !!token && !token.controllerId && !sheet;
  const death = /death save/i.test(label);
  const mood: NatMood = n === 20 ? (creature ? 'menace' : 'triumph') : death && !creature ? 'grave' : creature ? 'gift' : 'blunder';
  const who = token?.label ?? sheet?.name ?? '';
  const rest = who && label.startsWith(who) ? label.slice(who.length).replace(/^[\s·:—]+/, '') : label;
  const what = save ? `cứu ${save[2]}` : death ? 'death save' : rest.split(/ — | · | \(|→|: /)[0].trim().slice(0, 48);
  const lines = LINES[mood];
  // the same line on every screen
  const pick = [...entry.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % lines.length;
  const line = n === 20 && death && !creature ? 'Đứng dậy!' : entry.attack?.crit && mood === 'triumph' ? 'Chí mạng!' : lines[pick];
  return { id: entry.id, natural: n, mood, who, what, line };
}
