import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CharacterSheet, SubclassFeatureDef, Token } from '@dnd-table/shared';
import { registerFeatureDefs } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { createToken } from './factory.js';
import { Room } from './room.js';

const DEFS = [
  { id: 't-mass', class: 'barbarian', subclass: 'Path of Test Mass', level: 3, name: 'Mass', description: '', counter: { label: 'Mass', max: 6, rage: true, onAttack: true, onDamage: true } },
  { id: 't-skin', class: 'barbarian', subclass: 'Path of Test Mass', level: 6, name: 'Skin', description: '', passive: { rageTurnTempHp: 'mod:con+lvl/2' } },
] as SubclassFeatureDef[];

function setup(level: number, subclass = 'Path of Test Mass') {
  registerFeatureDefs(DEFS);
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-counter-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  const tok = createToken({ label: 'Barb', x: 0, y: 0 });
  room.state.tokens.push(tok);
  const sheet = {
    ...blankSheetForTests('p1', 'Barb'),
    className: 'Barbarian', subclass, level,
    classes: [{ name: 'Barbarian', subclass, level }],
    abilities: { str: 16, dex: 12, con: 14, int: 8, wis: 10, cha: 8 },
    maxHp: 40, currentHp: 40, tempHp: 0, raging: true, featureCounters: { 't-mass': 1 },
    tokenId: tok.id,
  } as CharacterSheet;
  room.state.sheets.push(sheet);
  const r = room as unknown as { applyDamage(t: Token, n: number): unknown; processTurnEffects(t: Token, p: string): void };
  return { room, tok, sheet, r };
}

afterEach(() => registerFeatureDefs([]));

describe('feature counters on the server', () => {
  it('taking damage while raging grows Mass (control: no rage, no growth)', () => {
    const { tok, sheet, r } = setup(3);
    r.applyDamage(tok, 5);
    expect(sheet.featureCounters?.['t-mass']).toBe(2);
    const b = setup(3);
    b.sheet.raging = false;
    b.r.applyDamage(b.tok, 5);
    expect(b.sheet.featureCounters?.['t-mass']).toBe(1);
  });

  it('once per turn in combat', () => {
    const { room, tok, sheet, r } = setup(3);
    room.state.initiative = { ...room.state.initiative, running: true, round: 2, turnIndex: 0 };
    r.applyDamage(tok, 3);
    r.applyDamage(tok, 3);
    expect(sheet.featureCounters?.['t-mass']).toBe(2);
    room.state.initiative = { ...room.state.initiative, turnIndex: 1 };
    r.applyDamage(tok, 3);
    expect(sheet.featureCounters?.['t-mass']).toBe(3);
  });

  it('start of turn while raging: temp HP = CON + half level (control: below level 6, none)', () => {
    const { tok, sheet, r } = setup(6);
    r.processTurnEffects(tok, 'start-of-turn');
    expect(sheet.tempHp).toBe(2 + 3);
    const low = setup(5);
    low.r.processTurnEffects(low.tok, 'start-of-turn');
    expect(low.sheet.tempHp ?? 0).toBe(0);
  });
});
