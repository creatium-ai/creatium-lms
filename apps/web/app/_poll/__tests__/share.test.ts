import { expect, it } from 'vitest';
import { CALLS, LIST, resultsOf } from '../../../test/poll';
import { percentOf, shareOf } from '../share';

it('counts the part of the people, also where nobody or somebody twice answered', () => {
  expect(percentOf(resultsOf(2, 1), CALLS.id)).toBe('67%');
  expect(percentOf(resultsOf(0, 0), LIST.id)).toBe('0%');
  // Three people who could pick several: both answers together are more than everyone.
  const several = resultsOf(3, 2, 3);
  expect([shareOf(several, CALLS.id), percentOf(several, LIST.id)]).toEqual([1, '67%']);
  expect(percentOf(several, 'unknown')).toBe('0%');
});
