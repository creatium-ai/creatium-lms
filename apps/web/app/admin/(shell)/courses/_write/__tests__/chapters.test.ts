import { expect, it } from 'vitest';
import { changeLevel, dropChapter, family, move } from '../chapter-order';
import { newChapter } from '../useBook';

const a = newChapter();
const b = newChapter();
const child = { ...newChapter(), level: 2 as const };
const entries = [a, child, b];
it('moves whole chapters, by button or by drag', () => {
  expect(move(entries, 0, 1)).toEqual([b, a, child]);
  expect(move(entries, 2, -1)).toEqual([b, a, child]);
  expect(family(entries, 0)).toEqual([a, child]);
  expect(
    dropChapter(entries, {
      of: 'item',
      key: child.id,
      shift: 1,
      place: { moduleKey: b.id, index: 0 },
    }),
  ).toEqual([a, b, child]);
  expect(move(entries, 1, -1)).toBe(entries);
});
it('keeps a parent and never makes a third level', () => {
  expect(changeLevel(entries, 0)).toBe(entries);
  expect(changeLevel([b, a, child], 1)[1]).toBe(a);
  expect(changeLevel(entries, 2)[2]?.level).toBe(2);
  expect(changeLevel(entries, 1)[1]?.level).toBe(1);
});
