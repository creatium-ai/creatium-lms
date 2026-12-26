import { expect, it } from 'vitest';
import { solve } from '../solve';

it('finds the numbers behind the results', () => {
  const lines = [
    [2, 1, -1],
    [-3, -1, 2],
    [-2, 1, 2],
  ];
  const found = solve(lines, [8, -11, -3]);
  [2, 3, -1].forEach((wanted, at) => expect(found[at]).toBeCloseTo(wanted, 10));
});

it('also when a line starts with nothing', () => {
  const lines = [
    [0, 1],
    [1, 1],
  ];
  expect(solve(lines, [3, 5])).toEqual([2, 3]);
});
