import { describe, expect, it } from 'vitest';
import { STORY_CUES, STORY_GROUPS, isStoryCue } from './storyCues.js';

describe('storytelling cues', () => {
  it('ids are unique, every cue sits in a listed group, every group has cues', () => {
    const ids = STORY_CUES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const groups = new Set(STORY_GROUPS.map((g) => g.id));
    for (const c of STORY_CUES) expect(groups.has(c.group)).toBe(true);
    for (const g of STORY_GROUPS) expect(STORY_CUES.some((c) => c.group === g.id)).toBe(true);
  });
  it('isStoryCue accepts only listed ids', () => {
    expect(isStoryCue('knock-deep')).toBe(true);
    expect(isStoryCue('knock')).toBe(false);
    expect(isStoryCue(undefined)).toBe(false);
    expect(isStoryCue({ toString: () => 'thunder' })).toBe(false);
  });
});
