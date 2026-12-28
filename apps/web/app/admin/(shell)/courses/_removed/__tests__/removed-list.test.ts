import type { RemovedItem } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { itemId } from '../../../../../../test/modules';
import { withFirstPage, withOlder, withoutLesson } from '../removed-list';

const DAY = (day: number) => `2024-11-0${day}T10:00:00.000Z`;
/** Lesson `n` was removed on day `n`, unless it says another one. */
const lesson = (n: number, day = n): RemovedItem => ({
  ...{ id: itemId(n), title: `Lesson ${n}`, kind: 'page', started: false },
  removedAt: DAY(day),
  removal: DAY(day),
  keptUntil: DAY(day),
});
const page = (next: string | null, ...numbers: number[]) => ({
  lessons: numbers.map((n) => lesson(n)),
  next,
});

describe('the removed lessons on screen', () => {
  it('go on with the next page, each of them once', () => {
    expect(withOlder(page('a', 9, 8, 7), page('b', 7, 6))).toEqual(page('b', 9, 8, 7, 6));
  });

  it('do not go on when all of them are there by now', () => {
    expect(withOlder(page(null, 9, 8), page(null, 8, 7))).toEqual(page(null, 9, 8));
  });

  it('are without the one that is back', () => {
    expect(withoutLesson(page('a', 9, 8, 7), itemId(8))).toEqual(page('a', 9, 7));
  });

  it.each([
    ['a gap after the new page', page(null, 5, 4), page('z', 9, 8), page('z', 9, 8)],
    ['a gap before another cursor', page('a', 5, 4), page('z', 9, 8), page('z', 9, 8)],
    ['the older ones stay below it', page('b', 9, 8, 7, 6), page('a', 9, 8), page('b', 9, 8, 7, 6)],
    ['one that someone restored goes', page('b', 9, 8, 7, 6), page('a', 9, 7), page('b', 9, 7, 6)],
    ['one that slid out of it stays', page('a', 7, 6), page('z', 9, 7), page('a', 9, 7, 6)],
    ['all that was read is still all', page(null, 7, 6, 5), page('a', 7, 6), page(null, 7, 6, 5)],
    [
      'its own next page counts when nothing is below',
      page('a', 7),
      page('b', 7, 6),
      page('b', 7, 6),
    ],
    ['it is everything when nothing follows it', page('a', 9, 8, 7), page(null, 9), page(null, 9)],
    ['nothing is left', page('a', 9), page(null), page(null)],
  ])('when the first page is read again: %s', (_what, shown, first, expected) => {
    expect(withFirstPage(shown, first)).toEqual(expected);
  });

  it('keep their order when one save removed several', () => {
    const [c, b, a] = [lesson(3, 5), lesson(2, 5), lesson(1, 5)];
    const shown = { lessons: [c, b, a], next: null };
    expect(withFirstPage(shown, { lessons: [c, b], next: 'b' })).toEqual(shown);
  });
});
