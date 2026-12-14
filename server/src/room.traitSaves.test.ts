import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerMoonRules, registerSpeciesDefs, type CharacterSheet, type Participant, type SpeciesDef, type Token } from '@dnd-table/shared';
import { blankSheetForTests } from '../../shared/src/visibility.testutil.js';
import { Room } from './room.js';

// Invented species / moon (no setting content).
const slick: SpeciesDef = {
  id: 'slick', name: 'Slick', speed: 30,
  features: [
    { id: 'sl-skin', name: 'Slick Skin', description: '', passive: { escapeGrappleAdvantage: true } },
    { id: 'sl-body', name: 'Clay Body', description: '', passive: { conditionImmune: ['poisoned'] } },
    { id: 'sl-moon', name: 'Moon Blood', description: '', passive: { madnessAdvantageMoons: ['red'] } },
    { id: 'sl-will', name: 'Own Will', description: '', passive: { saveAdvantageVs: ['charmed'] } },
    { id: 'sl-land', name: 'Soft Landing', description: '', passive: { fall: { reducePerLevel: 5, noProne: true } } },
  ],
};
const jaws: SpeciesDef = {
  id: 'jaws', name: 'Jaws', speed: 30,
  features: [{ id: 'j-hold', name: 'Locking Jaws', description: '', passive: { grappleHoldDisadvantage: true } }],
};

beforeAll(() => {
  registerMoonRules({ madnessDcTable: [{ maxLevel: 999, dc: 11 }], moons: { red: {}, blue: {} } });
  const dir = mkdtempSync(join(tmpdir(), 'traitmad-'));
  const rows = [{ lo: 1, hi: 100, theme: 'T', effects: ['a', 'b', 'c'] }];
  writeFileSync(join(dir, 'm.json'), JSON.stringify({ short: rows, long: rows, indefinite: rows }));
  process.env.MADNESS_FILE = join(dir, 'm.json');
});
afterAll(() => {
  registerMoonRules({});
  delete process.env.MADNESS_FILE;
});
afterEach(() => {
  registerSpeciesDefs([]);
  vi.restoreAllMocks();
});

const dm: Participant = { id: 'dm', name: 'DM', role: 'dm', connected: true } as Participant;
const tok = (id: string, extra: object = {}): Token =>
  ({ id, label: id, x: 2, y: 2, size: 'medium', color: '#fff', hidden: false, currentHp: 30, maxHp: 30, armorClass: 12, effects: [], ...extra }) as unknown as Token;
const pc = (id: string, tokenId: string, species: string) =>
  Object.assign(blankSheetForTests(id, tokenId), { id, tokenId, species, level: 3, maxHp: 30, currentHp: 30 }) as CharacterSheet;
function setup(sheets: CharacterSheet[], tokens: Token[]) {
  registerSpeciesDefs([slick, jaws]);
  const room = new Room(join(mkdtempSync(join(tmpdir(), 'room-trait-')), 'room.json'), join(tmpdir(), 'none-bestiary.json'));
  room.state.participants.push(dm);
  room.state.tokens.push(...tokens);
  room.state.sheets.push(...sheets);
  return room;
}
const lastLog = (room: Room) => room.state.rollLog[room.state.rollLog.length - 1];
/** d20 faces in order: 0.05 → 2, 0.95 → 20 */
const faces = (...v: number[]) => {
  const spy = vi.spyOn(Math, 'random');
  for (const x of v) spy.mockReturnValueOnce((x - 1) / 20 + 0.001);
  spy.mockReturnValue(0.5);
};
const grappled = (holder: string) => ({ id: 'g1', name: 'Grappled', condition: 'grappled', escapeDc: 15, sourceTokenId: holder });

describe('trait mechanics on the server', () => {
  it('a slippery trait escapes a grapple with advantage (keeps the higher d20); control: no trait', () => {
    const room = setup([pc('a', 'ta', 'Slick'), pc('b', 'tb', 'Other')], [tok('ta', { effects: [grappled('foe')] }), tok('tb', { effects: [grappled('foe')] }), tok('foe')]);
    faces(2, 20);
    expect(room.apply(dm, { t: 'escapeGrapple', tokenId: 'ta', effectId: 'g1' })).toBeNull();
    expect(lastLog(room).label).toContain('lợi thế: Slick Skin');
    expect(lastLog(room).label).toContain('THOÁT');
    faces(2, 20);
    room.apply(dm, { t: 'escapeGrapple', tokenId: 'tb', effectId: 'g1' });
    expect(lastLog(room).label).not.toContain('lợi thế');
    expect(lastLog(room).label).toContain('vẫn bị ghì'); // the first d20 (2) only
  });

  it('a creature held by locking jaws escapes with disadvantage', () => {
    const room = setup([pc('h', 'th', 'Jaws')], [tok('foe', { effects: [grappled('th')] }), tok('th')]);
    faces(20, 2);
    room.apply(dm, { t: 'escapeGrapple', tokenId: 'foe', effectId: 'g1' });
    expect(lastLog(room).label).toContain('bất lợi: Locking Jaws');
    expect(lastLog(room).label).toContain('vẫn bị ghì');
  });

  it('a condition the species is immune to does not stick; control: another species keeps it', () => {
    const room = setup([pc('a', 'ta', 'Slick'), pc('b', 'tb', 'Other')], [tok('ta'), tok('tb')]);
    for (const id of ['ta', 'tb']) room.apply(dm, { t: 'applyEffect', targetTokenId: id, effect: { id: 'p-' + id, name: 'Poisoned', condition: 'poisoned' } });
    const conds = (id: string) => room.state.tokens.find((t) => t.id === id)!.effects!.map((e) => e.condition);
    expect(conds('ta')).not.toContain('poisoned');
    expect(conds('tb')).toContain('poisoned');
  });

  it('madness save with advantage under the named moon only', () => {
    const room = setup([pc('a', 'ta', 'Slick')], [tok('ta')]);
    room.apply(dm, { t: 'setMoon', moon: { key: 'red', name: 'Red' } });
    // the save line itself (a failed save adds a second line naming the madness gained)
    const saveLine = (from: number) => room.state.rollLog.slice(from).map((l) => l.label).find((l) => /DC/.test(l)) ?? '';
    let from = room.state.rollLog.length;
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['ta'], dc: 11, tier: 'short' });
    expect(saveLine(from)).toContain('Moon Blood');
    room.apply(dm, { t: 'setMoon', moon: { key: 'blue', name: 'Blue' } });
    from = room.state.rollLog.length;
    room.apply(dm, { t: 'madnessSave', targetTokenIds: ['ta'], dc: 11, tier: 'short' });
    expect(saveLine(from)).not.toBe('');
    expect(saveLine(from)).not.toContain('Moon Blood');
  });

  it('advantage on a save against a condition the trait names (charmed), not against another (frightened)', () => {
    const room = setup([pc('a', 'ta', 'Slick')], [tok('ta')]);
    const cast = (condition: 'charmed' | 'frightened') =>
      room.apply(dm, { t: 'spellSave', targetTokenId: 'ta', ability: 'wis', dc: 15, label: 'Spell', effectOnFail: { id: 'x', name: condition, condition } });
    faces(2, 20);
    cast('charmed');
    expect(lastLog(room).label).toContain('THOÁT');
    faces(2, 20);
    cast('frightened');
    expect(lastLog(room).label).toContain('DÍNH');
  });

  it('falling: 1d6 per 10 ft and prone; a landing trait takes 5 × level off and keeps it standing', () => {
    const room = setup([pc('a', 'ta', 'Slick'), pc('b', 'tb', 'Other')], [tok('ta'), tok('tb')]);
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // every d6 a 6
    expect(room.apply(dm, { t: 'fall', tokenId: 'tb', feet: 30 })).toBeNull();
    const tb = room.state.tokens.find((t) => t.id === 'tb')!;
    expect(tb.currentHp).toBe(30 - 18);
    expect(tb.effects!.some((e) => e.condition === 'prone')).toBe(true);
    room.apply(dm, { t: 'fall', tokenId: 'ta', feet: 30 });
    const ta = room.state.tokens.find((t) => t.id === 'ta')!;
    expect(ta.currentHp).toBe(30 - (18 - 15));
    expect(ta.effects!.some((e) => e.condition === 'prone')).toBe(false);
    expect(lastLog(room).label).toContain('Soft Landing');
  });

  it('Monk 4+ Slow Fall: spends the reaction for −5 × Monk level; no reaction left → full damage; Monk 3 has none', () => {
    const monk = (id: string, tokenId: string, level: number) =>
      Object.assign(pc(id, tokenId, 'Other'), { className: 'Monk', level, classes: [{ name: 'Monk', level }] }) as CharacterSheet;
    const room = setup([monk('m', 'tm', 5), monk('n', 'tn', 3)], [tok('tm'), tok('tn')]);
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // every d6 a 6
    room.apply(dm, { t: 'fall', tokenId: 'tm', feet: 50 }); // 30 − 25
    const tm = room.state.tokens.find((t) => t.id === 'tm')!;
    expect(tm.currentHp).toBe(30 - 5);
    expect(tm.turnUsed?.reaction).toBe(true);
    expect(lastLog(room).label).toContain('Slow Fall');
    room.apply(dm, { t: 'fall', tokenId: 'tm', feet: 10 }); // reaction gone: the full 6
    expect(tm.currentHp).toBe(25 - 6);
    expect(lastLog(room).label).toContain('không còn reaction');
    room.apply(dm, { t: 'fall', tokenId: 'tn', feet: 30 });
    expect(room.state.tokens.find((t) => t.id === 'tn')!.currentHp).toBe(30 - 18);
  });
});
