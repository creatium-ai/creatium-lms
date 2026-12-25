import { describe, expect, it } from 'vitest';
import type { CourseCard } from '../../../_home/model';
import { boardOf, timeText } from '../board';

const card = (id: string, over: Partial<CourseCard> = {}): CourseCard => ({
  id,
  title: id,
  cover: '/a.webp',
  state: 'not_started',
  percent: null,
  href: `/learner?course=${id}`,
  ...over,
});
const due = (at: string, overdue = false) => ({ due: { at, overdue } });
const COURSES = [
  card('done early', { state: 'completed', completedAt: '2026-12-01T09:00:00.000Z' }),
  card('no date'),
  card('later', due('2027-01-04T09:00:00.000Z')),
  card('begun', { state: 'in_progress', ...due('2026-12-28T09:00:00.000Z') }),
  card('sooner', due('2026-12-30T09:00:00.000Z')),
  card('done last', { state: 'completed', completedAt: '2026-12-18T09:00:00.000Z' }),
  card('late', { state: 'in_progress', ...due('2026-12-20T09:00:00.000Z', true) }),
];
const ids = (shown: Parameters<typeof boardOf>[1]) => boardOf(COURSES, shown).map(({ id }) => id);

describe('the order of the board', () => {
  it('has the late ones first and the finished ones last', () => {
    expect(ids('all')).toEqual([
      'late',
      'begun',
      'sooner',
      'later',
      'no date',
      'done last',
      'done early',
    ]);
  });

  it('has a finished one with new lessons after those never finished', () => {
    const grown = card('grown', { state: 'in_progress', added: 1 });
    const done = card('done', { state: 'completed' });
    const order = boardOf([done, grown, card('waits')], 'all').map(({ id }) => id);
    expect(order).toEqual(['waits', 'grown', 'done']);
  });

  it('starts with the course the home is open on, also before a late one', () => {
    const order = boardOf(COURSES, 'all', 'begun').map(({ id }) => id);
    expect(order.slice(0, 3)).toEqual(['begun', 'late', 'sooner']);
    expect(boardOf(COURSES, 'completed', 'begun').map(({ id }) => id)).toEqual(ids('completed'));
  });

  it('shows what is in progress, late or not, or what is completed', () => {
    expect(ids('in_progress')).toEqual(['late', 'begun']);
    expect(ids('completed')).toEqual(['done last', 'done early']);
  });
});

it.each([
  [0, null],
  [59, '<1m'],
  [150, '2m'],
  [3600, '1h'],
  [24_000, '6h 40m'],
  [400_000, '111h'],
])('says %i seconds as %s', (seconds, text) => {
  expect(timeText(seconds)).toBe(text);
});
