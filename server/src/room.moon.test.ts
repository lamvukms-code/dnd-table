import { afterAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerMoonRules, type Participant, type Token } from '@dnd-table/shared';
import { Room } from './room.js';

// Neutral test moons (a campaign's real moons live in a git-ignored local file).
registerMoonRules({
  traitTable: [
    { maxCr: 2, dc: 10, dice: '1d4' },
    { maxCr: 999, dc: 12, dice: '6' },
  ],
  moons: {
    frost: {
      effects: [
        { who: { monster: true }, name: 'Frost: cold', resist: ['cold'], upgradeToImmune: true, tempHp: 'cr' },
        { who: { monster: true, types: ['undead'] }, name: 'Frost: thorns', retaliate: { amount: 'cr', type: 'cold' } },
      ],
    },
    thunder: { damageBonus: [{ type: 'thunder', amount: 'pb' }] },
    tar: {
      speedHalfInDark: true,
      effects: [
        {
          who: { monster: true, notTypes: ['humanoid'] },
          name: 'Tar',
          burstOnDamage: { types: ['fire'], radiusFt: 10, ability: 'dex', dc: 'trait', damage: 'trait', damageType: 'fire' },
        },
      ],
    },
  },
});
afterAll(() => registerMoonRules({}));

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const sb = (meta: string, cr: string, extra: object = {}) => ({
  name: meta,
  meta,
  cr,
  abilities: { str: 10, dex: 1, con: 10, int: 10, wis: 10, cha: 10 },
  proficiencyBonus: 3,
  saveProficiencies: [],
  skills: [],
  initiativeMod: 0,
  actions: [],
  traits: [],
  ...extra,
});
const mon = (id: string, x: number, statblock: object): Token =>
  ({ id, label: id, x, y: 2, size: 'medium', color: '#fff', hidden: false, currentHp: 30, maxHp: 30, armorClass: 12, effects: [], statblock }) as unknown as Token;

function setup(...tokens: Token[]) {
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-moon-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm);
  room.state.tokens.push(...tokens);
  return room;
}
const raise = (room: Room, key: string | null) => room.apply(dm, { t: 'setMoon', moon: key ? { key, name: key } : null });

describe('moon rules on the server', () => {
  it('rising: effects + temp HP on monsters (resistant → immune), undead get thorns; setting removes them', () => {
    const beast = mon('beast', 2, sb('Large beast, unaligned', '3'));
    const icy = mon('icy', 5, sb('Medium undead', '1/2', { defenses: { resistances: ['cold'], immunities: [], vulnerabilities: [], conditionImmunities: [] } }));
    const room = setup(beast, icy);
    raise(room, 'frost');
    const [b, u] = room.state.tokens;
    expect(b.effects?.map((e) => e.name)).toEqual(['🌕 Frost: cold']);
    expect(b.effects?.[0].resist).toEqual(['cold']);
    expect(b.tempHp).toBe(3);
    expect(u.effects?.find((e) => e.name === '🌕 Frost: cold')?.immune).toEqual(['cold']);
    expect(u.effects?.find((e) => e.retaliate)?.retaliate).toEqual({ dice: '1', type: 'cold' }); // CR ½ → at least 1
    expect(u.tempHp).toBe(1);
    raise(room, null);
    expect(room.state.tokens.every((t) => !t.effects?.some((e) => e.moon))).toBe(true);
  });

  it('a monster added while the moon is up gets its effects; control: a moon without rules adds nothing', () => {
    const room = setup();
    raise(room, 'frost');
    room.apply(dm, { t: 'addToken', token: mon('late', 1, sb('Small beast', '1')) } as never);
    expect(room.state.tokens.at(-1)?.effects?.some((e) => e.name === '🌕 Frost: cold')).toBe(true);
    const other = setup(mon('x', 2, sb('Large beast', '3')));
    raise(other, 'no-such-moon');
    expect(other.state.tokens[0].effects ?? []).toEqual([]);
  });

  it('damage bonus: thunder save damage gets + the source PB; control: fire does not', () => {
    const room = setup(mon('src', 1, sb('Large beast', '3')), mon('t', 3, sb('Medium beast', '1')));
    raise(room, 'thunder');
    vi.spyOn(Math, 'random').mockReturnValue(0); // the save fails
    room.apply(dm, { t: 'spellSave', targetTokenId: 't', ability: 'con', dc: 30, label: 'Howl', damageOnFail: [{ dice: '4', type: 'thunder' }], sourceTokenId: 'src' });
    expect(room.state.tokens[1].currentHp).toBe(30 - 4 - 3);
    room.apply(dm, { t: 'spellSave', targetTokenId: 't', ability: 'con', dc: 30, label: 'Burn', damageOnFail: [{ dice: '4', type: 'fire' }], sourceTokenId: 'src' });
    expect(room.state.tokens[1].currentHp).toBe(30 - 7 - 4);
    vi.restoreAllMocks();
  });

  it('burst: the first fire damage sets it off (itself and creatures within 10 ft save); only once; humanoids are not coated', () => {
    const tar = mon('tar', 2, sb('Large ooze', '5'));
    const near = mon('near', 3, sb('Medium humanoid', '1'));
    const far = mon('far', 9, sb('Medium beast', '1'));
    const room = setup(tar, near, far);
    raise(room, 'tar');
    expect(room.state.tokens[1].effects ?? []).toEqual([]); // humanoid: no tar
    vi.spyOn(Math, 'random').mockReturnValue(0); // every save fails
    room.apply(dm, { t: 'spellSave', targetTokenId: 'tar', ability: 'dex', dc: 30, label: 'Fire', damageOnFail: [{ dice: '2', type: 'fire' }] });
    const [t, n, f] = room.state.tokens;
    expect(t.currentHp).toBe(30 - 2 - 6); // its own fire + the burst (trait damage 6)
    expect(n.currentHp).toBe(30 - 6);
    expect(f.currentHp).toBe(30); // out of range
    room.apply(dm, { t: 'spellSave', targetTokenId: 'tar', ability: 'dex', dc: 30, label: 'Fire', damageOnFail: [{ dice: '2', type: 'fire' }] });
    expect(room.state.tokens[1].currentHp).toBe(30 - 6); // no second burst
    vi.restoreAllMocks();
  });
});
