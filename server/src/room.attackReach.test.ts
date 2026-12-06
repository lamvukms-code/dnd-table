import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClientAction, Participant, Token } from '@dnd-table/shared';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'An', role: 'player', connected: true } as Participant;
const tok = (id: string, x: number, extra: Partial<Token> = {}): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 50, maxHp: 50, armorClass: 1, effects: [], ...extra }) as unknown as Token;

function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-reach-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.tokens.push(tok('hero', 0, { controllerId: 'p' }), tok('near', 1), tok('far', 3), tok('wayfar', 70));
  return room;
}
const swing = (target: string, extra: Partial<Extract<ClientAction, { t: 'attack' }>> = {}): ClientAction => ({
  t: 'attack', label: 'Sword', attackNotation: '1d20+50', damageParts: [{ dice: '1', type: 'slashing' }],
  targetTokenId: target, attackerTokenId: 'hero', attackRange: 'melee', rangeText: '5 ft', ...extra,
});

describe('attack reach on the server', () => {
  it("refuses a player's melee swing past reach, allows an adjacent one", () => {
    const room = setup();
    expect(room.apply(pl, swing('near'))).toBeNull();
    expect(room.apply(pl, swing('far'))).toMatch(/ngoài tầm với/);
  });

  it('a Reach weapon reaches 10 ft; a bow reaches its long range only', () => {
    const room = setup();
    expect(room.apply(pl, swing('far', { reachFeet: 15 }))).toBeNull();
    expect(room.apply(pl, swing('wayfar', { attackRange: 'ranged', rangeText: '80/320 ft' }))).toMatch(/ngoài tầm tối đa/);
    expect(room.apply(pl, swing('far', { attackRange: 'ranged', rangeText: '80/320 ft' }))).toBeNull();
  });

  it('the DM is not blocked; an attack with no range data (opportunity attack) is not checked', () => {
    const room = setup();
    expect(room.apply(dm, swing('far'))).toBeNull();
    expect(room.apply(pl, swing('far', { rangeText: undefined }))).toBeNull();
  });
});
