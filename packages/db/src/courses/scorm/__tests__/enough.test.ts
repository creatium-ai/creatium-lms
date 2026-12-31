import { describe, expect, it } from 'vitest';
import { enoughOf } from '../enough.js';

const [a, b, c] = [[['A']], [['B']], [['C']]];

describe('the lessons that are enough for a rule', () => {
  it.each([
    ['one of two', enoughOf([a, b], 1), [['A'], ['B']]],
    ['both', enoughOf([a, b], 2), [['A', 'B']]],
    [
      'two of three',
      enoughOf([a, b, c], 2),
      [
        ['A', 'B'],
        ['A', 'C'],
        ['B', 'C'],
      ],
    ],
    [
      'A and one of B and C',
      enoughOf([a, enoughOf([b, c], 1)], 2),
      [
        ['A', 'B'],
        ['A', 'C'],
      ],
    ],
    ['A twice', enoughOf([a, a], 2), [['A']]],
  ])('%s', (_, sets, expected) => {
    expect(sets).toEqual(expected);
  });

  it('takes one of many, and all but one', () => {
    const many = Array.from({ length: 100 }, (_, at) => [[String(at)]]);
    expect(enoughOf(many, 1)).toEqual(many.flat());
    expect(enoughOf(many.slice(0, 8), 1)).toHaveLength(8);
    expect(enoughOf(many, 99)).toHaveLength(100);
  });

  it('keeps a choice beside many lessons that are all needed', () => {
    const seven = Array.from({ length: 7 }, (_, at) => [[String(at)]]);
    const ways = enoughOf([...seven, enoughOf([a, b], 1)], 8);
    expect(ways).toEqual([
      [...seven.flat(2), 'A'],
      [...seven.flat(2), 'B'],
    ]);
  });

  it('asks for all of them when there are too many ways', () => {
    const many = Array.from({ length: 30 }, (_, at) => [[String(at)]]);
    expect(enoughOf(many, 15)).toEqual([many.flat(2)]);
    expect(enoughOf(many, 30)).toEqual([many.flat(2)]);
  });
});
