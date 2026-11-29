import type { CharacterSheet, MoonSubject, RoomState, Token } from '@dnd-table/shared';

/**
 * What the moon rules need to know about a token, on the client: its sheet, else its stat block with
 * a CR (older tokens carry none: taken from the bestiary entry they were spawned from).
 */
export function moonSubjectOf(token: Token | undefined, room: Pick<RoomState, 'sheets' | 'bestiary'> | null | undefined): MoonSubject {
  const sheet: CharacterSheet | undefined = token ? room?.sheets.find((s) => s.tokenId === token.id) : undefined;
  const sb = sheet ? null : (token?.statblock ?? null);
  const entry = sb ? room?.bestiary?.find((b) => b.id === sb.fromId || b.name === sb.name) : undefined;
  const cr = sb ? (sb.cr ?? entry?.cr) : undefined;
  return { sheet: sheet ?? null, statblock: sb ? { ...sb, cr, speedNote: entry?.speedNote } : null };
}
