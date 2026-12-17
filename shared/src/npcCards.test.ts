import { describe, expect, it } from 'vitest';
import { cardByAlias, cardForLabels, cardMentions, cardNamesRegex, parseNpcCards } from './npcCards.js';

const MD = `# Thẻ
lời dẫn

## Lính
### Đội trưởng Örn Vale
Gọi: Örn Vale, Örn
- **Vai:** gác cổng
### Vale
- khác

## Phe
### Hội Đèn
Gọi: Hội Đèn, the Lamps
`;
const cards = parseNpcCards(MD);

describe('npc cards', () => {
  it('reads groups, names and bodies', () => {
    expect(cards.map((c) => [c.group, c.name])).toEqual([
      ['Lính', 'Đội trưởng Örn Vale'],
      ['Lính', 'Vale'],
      ['Phe', 'Hội Đèn'],
    ]);
    expect(cards[0].aliases).toEqual(['Đội trưởng Örn Vale', 'Örn Vale', 'Örn']);
    expect(cards[0].body).toBe('- **Vai:** gác cổng');
  });
  it('finds a token by label, ignoring accents and case; longest name wins', () => {
    expect(cardForLabels(cards, 'orn vale, lính gác')?.id).toBe(cards[0].id);
    expect(cardForLabels(cards, 'Bà Vale')?.id).toBe('vale');
    expect(cardForLabels(cards, undefined, 'Thợ (Örn, suy sụp)')?.id).toBe(cards[0].id);
    expect(cardForLabels(cards, 'Hornet')).toBeUndefined(); // "orn" inside a word is not the name
  });
  it('splits running text on whole names', () => {
    const parts = 'Gặp Örn ở Valegate, hỏi the Lamps.'.split(cardNamesRegex(cards)!);
    expect(parts).toEqual(['Gặp ', 'Örn', ' ở Valegate, hỏi ', 'the Lamps', '.']);
    expect(cardByAlias(cards, parts[3])?.name).toBe('Hội Đèn');
    expect(cardNamesRegex([])).toBeNull();
  });
  it('lists where a chapter names a card, one entry per heading', () => {
    const m = cardMentions('# A\nkhông\n## B\n- **Örn** đứng. Örn nhìn.\nÖrn đi\n### C\n> Örn', cards[0]);
    expect(m).toEqual([
      { headingIndex: 1, heading: 'B', count: 3, text: 'Örn đứng. Örn nhìn.' },
      { headingIndex: 2, heading: 'C', count: 1, text: 'Örn' },
    ]);
  });
});
