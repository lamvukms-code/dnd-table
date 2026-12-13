import { describe, expect, it } from 'vitest';
import { splitOptionText } from './optionText.js';

const DESC =
  'Uses = PB; short rest returns 1. One phase per turn. Alpha (BA): teleport 30 ft. Beta (BA): +2 AC for 1 minute. Gamma (when you hit): next ally attack has advantage. App: one phase per turn in combat.';

describe('splitOptionText', () => {
  it('moves each option into its own text and keeps the common part', () => {
    const r = splitOptionText(DESC, ['Alpha', 'Beta', 'Gamma']);
    expect(r.byLabel.Alpha).toBe('Alpha (BA): teleport 30 ft.');
    expect(r.byLabel.Beta).toBe('Beta (BA): +2 AC for 1 minute.');
    expect(r.byLabel.Gamma).toBe('Gamma (when you hit): next ally attack has advantage.');
    expect(r.rest).toBe('Uses = PB; short rest returns 1. One phase per turn. App: one phase per turn in combat.');
  });

  it('matches a button label by the part before its colon', () => {
    const r = splitOptionText('Heart: when you drop to 0 HP you stay at 1. Once per long rest.', ['Heart: back to 1 HP']);
    expect(r.byLabel['Heart: back to 1 HP']).toBe('Heart: when you drop to 0 HP you stay at 1. Once per long rest.');
    expect(r.rest).toBe('');
  });

  it('control: a name in the middle of a sentence is not an option heading', () => {
    const r = splitOptionText('You lose Smite and gain the spell Alpha (always prepared): bonus action after a hit.', ['Alpha']);
    expect(r.byLabel).toEqual({});
  });

  it('control: a label mentioned without a colon is not an option heading', () => {
    const r = splitOptionText('Your Alpha strike gets stronger. Beta grows too.', ['Alpha', 'Beta']);
    expect(r.byLabel).toEqual({});
    expect(r.rest).toBe('Your Alpha strike gets stronger. Beta grows too.');
  });
});
