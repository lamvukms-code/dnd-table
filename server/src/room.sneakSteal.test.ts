import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ActiveEffect, CharacterSheet, OnHitEffect, Participant, TokenStatblock } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { createToken } from './factory.js';
import { Room } from './room.js';

const dm = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
function setup() {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-steal2-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm);
  const me = createToken({ label: 'Thief', x: 0, y: 0 });
  const foe = createToken({
    label: 'Foe', x: 1, y: 0, maxHp: 20, currentHp: 20,
    statblock: { name: 'Foe', abilities: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 8 }, proficiencyBonus: 2, saveProficiencies: [], skills: [] } as unknown as TokenStatblock,
  });
  foe.tempHp = 5;
  room.state.tokens.push(me, foe);
  room.state.sheets.push({ ...blankSheetForTests('dm', 'Thief'), tokenId: me.id, abilities: { str: 10, dex: 16, con: 12, int: 10, wis: 10, cha: 10 }, maxHp: 20, currentHp: 10 } as CharacterSheet);
  return { room, me, foe, sheet: () => room.state.sheets[0] };
}
const scoreFx = (ability: 'dex' | 'str', amount: number): ActiveEffect => ({ id: '', name: `fx ${ability} ${amount}`, abilityScoreMod: { ability, amount } });

describe('stolen ability points count everywhere', () => {
  it('the sheet score (and the AC from DEX) moves with the effect and comes back after', () => {
    const { room, me, sheet } = setup();
    room.apply(dm, { t: 'applyEffect', targetTokenId: me.id, effect: scoreFx('dex', 2) } as never);
    expect(sheet().abilities.dex).toBe(18);
    expect(sheet().abilityFx).toEqual({ dex: 2 });
    expect(me.armorClass).toBe(14); // 10 + DEX 18 (+4)
    const id = me.effects!.find((e) => e.abilityScoreMod)!.id;
    room.apply(dm, { t: 'removeEffect', tokenId: me.id, effectId: id } as never);
    expect(sheet().abilities.dex).toBe(16);
    expect(sheet().abilityFx).toBeUndefined();
    expect(me.armorClass).toBe(13);
  });
  it('a player save of the sheet cannot rewrite the effect bookkeeping', () => {
    const { room, me, sheet } = setup();
    room.apply(dm, { t: 'applyEffect', targetTokenId: me.id, effect: scoreFx('dex', 2) } as never);
    const s = sheet();
    room.apply(dm, { t: 'upsertSheet', sheet: { ...s, notes: 'x', abilityFx: undefined }, base: s } as never);
    expect(sheet().abilityFx).toEqual({ dex: 2 });
    expect(sheet().abilities.dex).toBe(18);
  });
  it('a monster stat block loses the points too', () => {
    const { room, foe } = setup();
    room.apply(dm, { t: 'applyEffect', targetTokenId: foe.id, effect: scoreFx('str', -2) } as never);
    expect(foe.statblock!.abilities.str).toBe(12);
  });
});

describe('the steal a Sneak Attack carries', () => {
  const steal: OnHitEffect = {
    label: 'Lift', save: { ability: 'cha', dc: 30 },
    effect: { id: '', name: 'lost', acBonus: -1, stolenBy: 's' },
    selfEffect: { id: '', name: 'gained', acBonus: 1, sourceSheetId: 's' },
    drain: { dice: '4', type: 'necrotic' },
    stealTempHp: 3,
  };
  // a fixed d20 of 11 (natural 1 / 20 decide saves on their own)
  beforeEach(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));
  afterEach(() => vi.restoreAllMocks());
  it('a failed save: target loses, thief gains (not stacking), temp HP taken', () => {
    const { room, me, foe, sheet } = setup();
    const hit = (o: OnHitEffect) => (room as unknown as { applyOnHit(l: OnHitEffect[], t: unknown, a: unknown): void }).applyOnHit([o], foe, me);
    hit({ ...steal, drain: undefined });
    expect(foe.effects?.map((e) => e.name)).toEqual(['lost']);
    expect(me.effects?.map((e) => e.name)).toEqual(['gained']);
    expect(foe.tempHp).toBe(0);
    expect(sheet().tempHp).toBe(3); // 5 taken, at most 3 kept
    hit({ ...steal, drain: undefined });
    expect(me.effects?.filter((e) => e.name === 'gained')).toHaveLength(1);
  });
  it('the HP extra: the target loses what was rolled, the thief heals the same', () => {
    const { room, me, foe, sheet } = setup();
    foe.tempHp = 0;
    (room as unknown as { applyOnHit(l: OnHitEffect[], t: unknown, a: unknown): void }).applyOnHit([{ ...steal, stealTempHp: undefined }], foe, me);
    expect(foe.currentHp).toBe(16);
    expect(sheet().currentHp).toBe(14);
  });
  it('a passed save: nothing happens', () => {
    const { room, me, foe, sheet } = setup();
    const hit = (o: OnHitEffect) => (room as unknown as { applyOnHit(l: OnHitEffect[], t: unknown, a: unknown): void }).applyOnHit([o], foe, me);
    hit({ ...steal, save: { ability: 'cha', dc: -50 } });
    expect(foe.effects ?? []).toHaveLength(0);
    expect(me.effects ?? []).toHaveLength(0);
    expect(foe.currentHp).toBe(20);
    expect(sheet().currentHp).toBe(10);
    expect(foe.tempHp).toBe(5);
  });
});
