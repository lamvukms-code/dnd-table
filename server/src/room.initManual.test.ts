import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { featureRiders, registerInvocationDefs, WARLOCK_INVOCATIONS_DRAFT } from '@dnd-table/shared';
import type { CharacterSheet, Participant, Token } from '@dnd-table/shared';
import { Room } from './room.js';

// Invented features (no setting content).
const before = WARLOCK_INVOCATIONS_DRAFT.length;
const whileEffect = ['Ember Dance'];
const rider = { dice: '3', type: 'fire', scope: 'any', armed: true, oncePerTurn: true, whileEffect } as const;
registerInvocationDefs([
  { id: 't-dance', name: 'Ember Dance', guidance: '', passive: { riders: [{ ...rider, label: 'Ember', whileEffect: [...whileEffect] }] } },
  { id: 't-paid', name: 'Paid Dance', guidance: '', passive: { riders: [{ ...rider, label: 'Paid', whileEffect: [...whileEffect], attackMod: -5 }] } },
]);

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const p1 = { id: 'p1', name: 'P1', role: 'player', connected: true } as Participant;
const p2 = { id: 'p2', name: 'P2', role: 'player', connected: true } as Participant;
const tok = (id: string, x: number, extra: Partial<Token> = {}): Token =>
  ({ id, label: id, x, y: 0, size: 'medium', color: '#fff', hidden: false, currentHp: 50, maxHp: 50, armorClass: 10, effects: [], ...extra }) as unknown as Token;
const pc = (id: string, ownerId: string, feats: string[] = [], features: string[] = []): CharacterSheet =>
  ({
    id: `s-${id}`, ownerId, name: id, className: 'Monk', level: 3, classes: [{ name: 'Monk', level: 3 }], proficiencyBonus: 2,
    abilities: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 }, currentHp: 30, maxHp: 30, tempHp: 0, speed: 30, inventory: [], actions: [],
    damageRiders: [], resources: [], spellSlots: [], spells: [], notes: '', tokenId: id,
    feats: feats.map((name, i) => ({ id: `ft${i}`, name })), features: features.map((name, i) => ({ id: `f${i}`, name, source: 'Test', description: '' })),
  }) as unknown as CharacterSheet;

function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-manual-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm, p1, p2);
  room.state.tokens.push(tok('a', 0), tok('b', 1), tok('c', 2), tok('late', 3), tok('m', 4, { statblock: { name: 'm', actions: [], traits: [], abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } } as never));
  room.state.sheets.push(pc('a', 'p1', ['Alert'], ['Ember Dance', 'Paid Dance']), pc('b', 'p2'), pc('c', 'p2'), pc('late', 'p2'));
  const entry = (id: string, initiative: number) => ({ id: `e-${id}`, name: id, initiative, tokenId: id, isActive: false, hasGone: false });
  room.state.initiative = { entries: [entry('m', 20), entry('b', 15), entry('c', 10), entry('a', 5)], round: 1, turnIndex: 0, running: false };
  return room;
}
const names = (r: Room) => r.state.initiative.entries.map((e) => e.name).join(' ');
const go = (r: Room, who: Participant, a: unknown) => r.apply(who, a as never);
/** `total` = d20 + DEX 3 (the server takes the modifier from the sheet). */
const roll = (r: Room, name: string, total: number) => {
  vi.spyOn(Math, 'random').mockReturnValue((total - 3 - 1) / 20 + 0.001);
  return go(r, p2, { t: 'rollInitiative', name, mod: 0, tokenId: name });
};

beforeEach(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

describe('an order the DM set by hand survives late rolls and Start', () => {
  it('late roll slots in, the rest stays; Start changes nothing', () => {
    const r = setup();
    expect(go(r, dm, { t: 'initReorder', order: ['e-a', 'e-m', 'e-b', 'e-c'] })).toBeNull();
    expect(roll(r, 'late', 12)).toBeNull();
    expect(names(r)).toBe('a m b late c');
    go(r, dm, { t: 'initStart' });
    expect(names(r)).toBe('a m b late c');
    expect(r.state.initiative.entries[0].isActive).toBe(true);
  });
  it('control: with no hand-made order a late roll sorts everything', () => {
    const r = setup();
    r.state.initiative.entries.reverse();
    roll(r, 'late', 12);
    expect(names(r)).toBe('m b late c a');
  });
  it('editing or removing one entry keeps a roll that landed meanwhile', () => {
    const r = setup();
    roll(r, 'late', 12);
    go(r, dm, { t: 'initEdit', id: 'e-a', initiative: 18 });
    expect(names(r)).toBe('m a b late c');
    go(r, dm, { t: 'initRemove', id: 'e-c' });
    expect(names(r)).toBe('m a b late');
    go(r, dm, { t: 'initAdd', name: 'trap', initiative: 13 });
    expect(names(r)).toBe('m a b trap late');
    for (const a of [{ t: 'initEdit', id: 'e-a', initiative: 1 }, { t: 'initRemove', id: 'e-a' }, { t: 'initAdd', name: 'x', initiative: 1 }]) expect(go(r, p1, a)).toBeTruthy();
    expect(names(r)).toBe('m a b trap late');
  });
  it('removing one that already went keeps everybody else’s turn this round', () => {
    const r = setup();
    go(r, dm, { t: 'initStart' });
    go(r, dm, { t: 'initNext' }); // m went
    go(r, dm, { t: 'initRemove', id: 'e-m' });
    go(r, dm, { t: 'initNext' });
    go(r, dm, { t: 'initNext' });
    expect([r.state.initiative.entries[0].name, r.state.initiative.round]).toEqual(['a', 1]);
    go(r, dm, { t: 'initNext' });
    expect([r.state.initiative.entries[0].name, r.state.initiative.round]).toEqual(['b', 2]);
  });
  it('Start can roll for characters who have no entry', () => {
    const r = setup();
    go(r, dm, { t: 'initStart' });
    expect(names(r)).not.toContain('late');
    const r2 = setup();
    go(r2, dm, { t: 'initStart', rollMissing: true });
    expect(names(r2)).toContain('late');
  });
});

describe('Alert swap', () => {
  const swap = { t: 'initAlertSwap', entryIdA: 'e-a', entryIdB: 'e-b' };
  it('trades counts with any ally, and a late roll does not undo it', () => {
    const r = setup();
    expect(go(r, p1, swap)).toBeNull();
    expect(names(r)).toBe('m a c b');
    expect(r.state.initiative.entries.map((e) => e.initiative)).toEqual([20, 15, 10, 5]);
    roll(r, 'late', 12);
    expect(names(r)).toBe('m a late c b');
  });
  it('refused: no Alert, a monster, someone who already had a turn', () => {
    const r = setup();
    expect(go(r, p2, swap)).toBeTruthy();
    expect(go(r, p1, { ...swap, entryIdB: 'e-m' })).toBeTruthy();
    go(r, dm, { t: 'initStart' });
    expect(go(r, p1, swap)).toBeNull(); // right after Start, nobody of the two acted
    go(r, dm, { t: 'initNext' });
    expect(go(r, p1, swap)).toBeTruthy(); // a acts now
  });
  it('the count includes Alert: DEX +3 and proficiency +2', () => {
    const r = setup();
    r.state.initiative.entries = [];
    go(r, dm, { t: 'rollInitiativeGroup', tokenIds: ['a', 'b'] });
    const by = Object.fromEntries(r.state.initiative.entries.map((e) => [e.name, e.initiative]));
    expect(by.a - by.b).toBe(2);
  });
});

describe('a free once-per-turn rider of a dance arms itself', () => {
  const S = (r: Room) => r.state.sheets.find((s) => s.id === 's-a')!;
  const id = (r: Room, label: string) => featureRiders(S(r)).find((x) => x.label === label)!.id;
  const dance = { t: 'applyEffect', targetTokenId: 'a', effect: { id: '', name: 'Ember Dance' } };
  it('when the dance starts, and again on the next turn after it was spent', () => {
    const r = setup();
    go(r, dm, { t: 'initReorder', order: ['e-a', 'e-m', 'e-b', 'e-c'] });
    go(r, dm, { t: 'initStart' });
    expect(S(r).featureRidersArmed ?? []).toEqual([]); // control: no dance yet
    go(r, dm, dance);
    expect(S(r).featureRidersArmed).toEqual([id(r, 'Ember')]); // the one with an attack penalty is never armed for you
    go(r, dm, { t: 'attack', label: 'x', attackNotation: '1d20+100', damageParts: [{ dice: '1', type: 'bludgeoning' }, { dice: '3', type: 'fire', label: 'Ember' }], targetTokenId: 'm', attackerTokenId: 'a', attackerSheetId: 's-a', attackRange: 'melee' });
    expect(S(r).featureRidersArmed ?? []).toEqual([]);
    for (let i = 0; i < 4; i++) go(r, dm, { t: 'initNext' });
    expect(S(r).featureRidersArmed).toEqual([id(r, 'Ember')]);
  });
});

describe('DM puts someone in front of the active turn', () => {
  it('the interrupted turn does not start twice; an extra turn is a real new turn', () => {
    const r = setup();
    go(r, dm, { t: 'initStart' });
    const m = r.state.tokens.find((t) => t.id === 'm')!;
    const b = r.state.tokens.find((t) => t.id === 'b')!;
    m.turnUsed = { action: true } as never;
    go(r, dm, { t: 'initReorder', order: ['e-b', 'e-m', 'e-c', 'e-a'] });
    b.turnUsed = { action: true } as never;
    go(r, dm, { t: 'initNext' });
    expect(names(r).startsWith('m')).toBe(true);
    expect(m.turnUsed).toEqual({ action: true });
    go(r, dm, { t: 'initReorder', order: ['e-b', 'e-m', 'e-c', 'e-a'] }); // b again this round
    expect(b.turnUsed).toBeUndefined();
  });
});

describe('an NPC marked as an ally', () => {
  const walk = (r: Room) => {
    go(r, dm, { t: 'initReorder', order: ['e-a', 'e-m', 'e-b', 'e-c'] });
    go(r, dm, { t: 'initStart' });
    r.state.tokens.find((t) => t.id === 'a')!.x = 3;
    go(r, dm, { t: 'updateToken', id: 'a', patch: { x: 0, y: 4 } });
    return (r.state.oaPrompts ?? []).filter((p) => p.reactorTokenId === 'm').length;
  };
  it('gets no opportunity attack on the party; unmarked (control) it does', () => {
    expect(walk(setup())).toBe(1);
    const r = setup();
    expect(go(r, dm, { t: 'updateToken', id: 'm', patch: { side: 'party' } })).toBeNull();
    expect(walk(r)).toBe(0);
    go(r, p2, { t: 'updateToken', id: 'b', patch: { side: 'party' } });
    expect(r.state.tokens.find((t) => t.id === 'b')!.side).toBeUndefined();
  });
});
