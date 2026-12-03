import { describe, expect, it } from 'vitest';
import { dmMapCandidates, isDmMapFile, pairMapFiles, playerMapFileOf } from './dmMap.js';

const files = ['campaign/a.webp', 'campaign/a_gm.webp', 'pack/r1.webp', 'pack/r1_marked.webp', 'solo/b.webp', 'odd/c_gm.webp'];

describe('DM map pairs', () => {
  it('recognises DM copies', () => {
    expect(isDmMapFile('campaign/a_gm.webp')).toBe(true);
    expect(isDmMapFile('/maps/x/r1_marked.png?v=2')).toBe(true);
    expect(isDmMapFile('campaign/a.webp')).toBe(false);
    expect(isDmMapFile('campaign/gm_hall.webp')).toBe(false); // control: "gm" elsewhere in the name
    expect(playerMapFileOf('campaign/a_gm.webp')).toBe('campaign/a.webp');
    expect(dmMapCandidates('campaign/a.webp')).toEqual(['campaign/a_gm.webp', 'campaign/a_marked.webp']);
    expect(dmMapCandidates('campaign/a_gm.webp')).toEqual([]);
  });

  it('gives the same pair whichever image of it is chosen', () => {
    expect(pairMapFiles('campaign/a.webp', files)).toEqual({ player: 'campaign/a.webp', dm: 'campaign/a_gm.webp' });
    expect(pairMapFiles('campaign/a_gm.webp', files)).toEqual({ player: 'campaign/a.webp', dm: 'campaign/a_gm.webp' });
    expect(pairMapFiles('pack/r1.webp', files)).toEqual({ player: 'pack/r1.webp', dm: 'pack/r1_marked.webp' });
  });

  it('a map without a pair has no DM copy; a lone DM image is used for everyone', () => {
    expect(pairMapFiles('solo/b.webp', files)).toEqual({ player: 'solo/b.webp' });
    expect(pairMapFiles('odd/c_gm.webp', files)).toEqual({ player: 'odd/c_gm.webp' });
  });
});
