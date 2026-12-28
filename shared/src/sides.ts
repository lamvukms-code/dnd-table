import type { CharacterSheet, Token } from './types.js';

/**
 * The party's side: a character's token, one a player controls, or a creature the DM marked as an
 * ally (`token.side`). Everything else on the map is the DM's side.
 */
export function isPartySide(
  t: Pick<Token, 'id' | 'controllerId' | 'side'>,
  sheets: Pick<CharacterSheet, 'tokenId'>[],
): boolean {
  return t.side === 'party' || !!t.controllerId || sheets.some((s) => s.tokenId === t.id);
}
