import { expect, it } from 'vitest';
import { percentOfAll, percentSoFar, shareSoFar } from '../percent';

const EVERY = Array.from({ length: 100 }, (_, percent) => percent);

it('says a whole share as it is, and rounds the others down', () => {
  expect(EVERY.map((part) => percentOfAll(part, 100))).toEqual(EVERY);
  expect(EVERY.map((part) => percentSoFar(part / 100))).toEqual(EVERY);
  expect([percentOfAll(399, 400), percentOfAll(4, 4), percentSoFar(0.996)]).toEqual([99, 100, 99]);
});

it('never says 100% of what is still going on', () => {
  expect(percentSoFar(1)).toBe(99);
  expect([0, 0.4, 0.99, 0.996, 1].map(shareSoFar)).toEqual([0, 0.4, 0.99, 0.99, 0.99]);
});
