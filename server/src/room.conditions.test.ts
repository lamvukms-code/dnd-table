import { describe, expect, it, vi, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ActiveEffect, ConditionType, Participant, Token } from '@dnd-table/shared';
import { Room } from './room.js';

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const p1: Participant = { id: 'p1', name: 'An', role: 'player', connected: true } as Participant;
const tok = (id: string, effects: ActiveEffect[] = []): Token =>
  ({ id, label: id, x: 2, y: 2, size: 'medium', color: '#fff', hidden: false, controllerId: 'p1', currentHp: 20, maxHp: 20, armorClass: 12, effects }) as unknown as Token;
const fx = (condition: ConditionType): ActiveEffect => ({ id: condition, name: condition, condition }) as ActiveEffect;
function setup(t: Token) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-cond-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, p1);
  room.state.tokens.push(t);
  return room;
}
afterEach(() => vi.restoreAllMocks());

describe('conditions on the server', () => {
  it('a grappled / restrained token can\'t be moved by its player, in combat or not; the DM still can', () => {
    for (const c of ['grappled', 'restrained'] as ConditionType[]) {
      const room = setup(tok('a', [fx(c)]));
      expect(room.apply(p1, { t: 'updateToken', id: 'a', patch: { x: 5, y: 2 } })).toBeTruthy(); // refused
      expect(room.state.tokens[0].x).toBe(2);
      room.apply(dm, { t: 'updateToken', id: 'a', patch: { x: 5, y: 2 } });
      expect(room.state.tokens[0].x).toBe(5);
    }
    // control: a free token moves
    const free = setup(tok('b'));
    free.apply(p1, { t: 'updateToken', id: 'b', patch: { x: 6, y: 2 } });
    expect(free.state.tokens[0].x).toBe(6);
  });
});
