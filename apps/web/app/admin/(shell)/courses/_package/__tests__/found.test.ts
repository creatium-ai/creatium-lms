import { expect, it } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { anItem, itemId, theModules } from '../../../../../../test/modules';
import { foundIn, shownId } from '../found';

const PACKAGE = {
  id: '77777777-7777-4777-8777-777777777701',
  title: 'Height',
  createdAt: '2026-12-22T10:00:00.000Z',
};
const lesson = anItem(2, 'Data safety', { content: { kind: 'scorm' }, package: PACKAGE });
const divided = theModules({ modules: [{ id: itemId(9), title: 'One', items: [lesson] }] });
const onePart = (item = { ...lesson, id: COURSE_ID }) =>
  theModules({ modules: [{ id: COURSE_ID, title: null, items: [item] }] });

it('names the package that is shown, none, or that nobody said', () => {
  expect(shownId(lesson)).toBe(PACKAGE.id);
  expect(shownId({ ...lesson, package: null })).toBeNull();
  expect(shownId(anItem(1, 'From an API of before'))).toBeUndefined();
  expect(shownId(undefined)).toBeUndefined();
});

it('finds what a lesson has now', () => {
  expect(foundIn(divided, 'item', lesson.id)).toEqual({ kind: 'now', package: PACKAGE });
  const link = theModules();
  expect(foundIn(link, 'item', itemId(1))).toEqual({ kind: 'now', package: null });
  expect(foundIn(divided, 'item', itemId(5))).toEqual({ kind: 'gone' });
});

it('finds what a course that is one part has now', () => {
  expect(foundIn(onePart(), 'course', COURSE_ID)).toEqual({ kind: 'now', package: PACKAGE });
  expect(foundIn(theModules({ modules: [] }), 'course', COURSE_ID)).toEqual({
    kind: 'now',
    package: null,
  });
  expect(foundIn(divided, 'course', COURSE_ID)).toEqual({ kind: 'gone' });
});

it('says so when the course could not be read', () => {
  expect(foundIn(null, 'item', lesson.id)).toEqual({ kind: 'unread' });
});
