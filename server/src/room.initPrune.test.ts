import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InitiativeEntry, Participant } from '@dnd-table/shared';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const ent = (id: string, initiative: number, tokenId?: string): InitiativeEntry => ({ id, name: id.toUpperCase(), initiative, tokenId, isActive: false, hasGone: false });
const fresh = () => new Room(join(mkdtempSync(join(tmpdir(), 'room-prune-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
const ids = (room: Room) => room.state.initiative.entries.map((e) => `${e.id}${e.isActive ? '!' : ''}`);

describe('initiative entries of tokens that no longer exist', () => {
  it('deleting a scene takes its tokens off the initiative bar', () => {
    const room = fresh();
    room.apply(dm, { t: 'addToken', token: { label: 'Hero', x: 0, y: 0 } as never });
    const hero = room.state.tokens[0].id;
    room.apply(dm, { t: 'sceneCreate', name: 'B' });
    room.apply(dm, { t: 'addToken', token: { label: 'Ghoul', x: 0, y: 0 } as never });
    const ghoul = room.state.tokens[0].id;
    const sceneB = room.state.activeSceneId;
    room.state.initiative.entries = [ent('h', 15, hero), ent('g', 12, ghoul), ent('typed', 5)];
    expect(room.apply(dm, { t: 'initStart' })).toBeNull();
    expect(room.apply(dm, { t: 'sceneDelete', id: sceneB })).toBeNull();
    expect(ids(room)).toEqual(['h!', 'typed']); // the DM's hand-typed entry stays
  });

  it('a room file with a dangling entry is cleaned on load; the next entry takes the turn', () => {
    const dir = mkdtempSync(join(tmpdir(), 'room-prune-load-'));
    const file = join(dir, 'room.json');
    const a = fresh();
    a.apply(dm, { t: 'addToken', token: { label: 'Hero', x: 0, y: 0 } as never });
    const hero = a.state.tokens[0].id;
    a.state.initiative = { entries: [{ ...ent('ghost', 20, 'gone1'), isActive: true }, ent('h', 15, hero)], round: 2, turnIndex: 0, running: true };
    const { map: _m, tokens: _t, zones: _z, ...rest } = a.state as unknown as Record<string, unknown>;
    writeFileSync(file, JSON.stringify(rest));
    const b = new Room(file, join(tmpdir(), 'none-bestiary.json'));
    expect(ids(b)).toEqual(['h!']);
    expect(b.state.initiative.running).toBe(true);
  });
});
