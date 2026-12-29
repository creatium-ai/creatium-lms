import { describe, expect, it } from 'vitest';
import { countText, pick, whyNot } from '../choice';

const PAGE = [
  { id: 'a', name: 'Maya Ruiz', email: 'maya@example.org' },
  { id: 'b', name: null, email: 'ari@example.org' },
];

describe('who is chosen', () => {
  it('keeps those of other pages, by name, or by email for who has none', () => {
    const before = new Map([['z', 'Leo Park']]);
    const after = pick(before, ['z', 'a', 'b'], PAGE);
    expect([...after]).toEqual([
      ['z', 'Leo Park'],
      ['a', 'Maya Ruiz'],
      ['b', 'ari@example.org'],
    ]);
  });

  it('drops who is no longer ticked', () => {
    expect([...pick(new Map([['a', 'Maya Ruiz']]), [], PAGE)]).toEqual([]);
  });

  it.each([
    [['a'], ['a', 'b'], '1 chosen'],
    [['a', 'y', 'z'], ['a', 'b'], '3 chosen, 2 on other pages'],
    [['z'], ['a'], '1 chosen, on another page'],
    [[], ['a'], ''],
  ])('says how many, and how many are elsewhere: %j', (chosen, page, text) => {
    expect(countText(new Map(chosen.map((id) => [id, id])), page)).toBe(text);
  });

  it('cannot take a deactivated person, and says so', () => {
    expect(whyNot({ status: 'deactivated' })).toBe('Deactivated, so cannot be chosen');
    expect(whyNot({ status: 'invited' })).toBeUndefined();
  });
});
