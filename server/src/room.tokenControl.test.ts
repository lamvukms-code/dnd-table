import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, Participant } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { createToken } from './factory.js';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const pl = { id: 'p', name: 'P', role: 'player', connected: true } as Participant;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-tkctl-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, pl);
  room.state.sheets.push(
    { ...blankSheetForTests('p', 'Kael') } as CharacterSheet,
    { ...blankSheetForTests('p', 'Mira') } as CharacterSheet,
  );
  return room;
}
const sheet = (room: Room, name: string) => room.state.sheets.find((s) => s.name === name)!;

describe('token control: one token per character per scene', () => {
  it('re-linking a character to another token on this scene retires the old token and keeps its turn', () => {
    const room = setup();
    const a = createToken({ label: 'Token A', x: 0, y: 0, controllerId: 'p' });
    const b = createToken({ label: 'Token B', x: 3, y: 0, controllerId: 'p' });
    room.state.tokens.push(a, b);
    let s = sheet(room, 'Kael');
    room.apply(pl, { t: 'upsertSheet', sheet: { ...s, tokenId: a.id }, base: s } as never);
    room.state.initiative.entries.push({ id: 'e1', tokenId: a.id, name: 'Kael', initiative: 12 } as never);
    s = sheet(room, 'Kael');
    room.apply(pl, { t: 'upsertSheet', sheet: { ...s, tokenId: b.id }, base: s } as never);
    expect(room.state.tokens.map((t) => t.id)).toEqual([b.id]); // no "Kael" twin left behind
    expect(room.state.initiative.entries[0].tokenId).toBe(b.id);
    expect(sheet(room, 'Kael').tokenId).toBe(b.id);
  });

  it('a token on another scene is not touched by re-linking here', () => {
    const room = setup();
    const a = createToken({ label: 'Kael', x: 0, y: 0, controllerId: 'p' });
    room.state.tokens.push(a);
    let s = sheet(room, 'Kael');
    room.apply(pl, { t: 'upsertSheet', sheet: { ...s, tokenId: a.id }, base: s } as never);
    room.apply(dm, { t: 'sceneCreate', name: 'Hầm' } as never);
    const b = createToken({ label: 'x', x: 1, y: 1, controllerId: 'p' });
    room.state.tokens.push(b);
    s = sheet(room, 'Kael');
    room.apply(pl, { t: 'upsertSheet', sheet: { ...s, tokenId: b.id }, base: s } as never);
    expect(room.state.scenes[0].tokens.map((t) => t.id)).toEqual([a.id]);
  });

  it('placeParty brings every missing character onto the new scene, on separate free squares', () => {
    const room = setup();
    room.apply(dm, { t: 'sceneCreate', name: 'Hầm' } as never);
    room.state.tokens.push(createToken({ label: 'Rương', x: 5, y: 5 }));
    expect(room.apply(pl, { t: 'placeParty', x: 5, y: 5 } as never)).toBeTruthy(); // DM only
    expect(room.apply(dm, { t: 'placeParty', x: 5, y: 5 } as never)).toBeNull();
    const kael = room.state.tokens.find((t) => t.id === sheet(room, 'Kael').tokenId)!;
    const mira = room.state.tokens.find((t) => t.id === sheet(room, 'Mira').tokenId)!;
    expect(kael.label).toBe('Kael');
    expect(mira.label).toBe('Mira');
    const cells = room.state.tokens.map((t) => `${t.x},${t.y}`);
    expect(new Set(cells).size).toBe(3);
    // a second call has nothing to do and adds nothing
    expect(room.apply(dm, { t: 'placeParty', x: 5, y: 5 } as never)).toBeTruthy();
    expect(room.state.tokens.length).toBe(3);
  });

  it('placeParty re-uses a same-named token already on the scene instead of adding a twin', () => {
    const room = setup();
    room.apply(dm, { t: 'sceneCreate', name: 'Hầm' } as never);
    const old = createToken({ label: 'Kael', x: 9, y: 9, controllerId: 'p' });
    room.state.tokens.push(old);
    room.apply(dm, { t: 'placeParty', x: 2, y: 2 } as never);
    expect(sheet(room, 'Kael').tokenId).toBe(old.id);
    expect(room.state.tokens.filter((t) => t.label === 'Kael').length).toBe(1);
  });
});
