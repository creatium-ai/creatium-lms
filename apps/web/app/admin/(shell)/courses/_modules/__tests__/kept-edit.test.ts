import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editOf, withChange } from '../edit';
import { forgetEdit, keepEdit, KEPT_COURSES, readKeptEdit } from '../kept-edit';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';

const ADMIN = 'an-organisation:a-person';
const ANOTHER = 'an-organisation:another-person';
const EDIT = editOf(theModules());
const changed = (revision: number) => ({ ...EDIT, revision });
const course = (place: number): string => `course-${place}`;
const keepCourses = (count: number): void => {
  for (let place = 1; place <= count; place += 1) {
    keepEdit(ADMIN, course(place), changed(place));
  }
};
/** A module whose one item has a description of so many characters. */
const aModuleOf = (length: number) => ({
  id: moduleId(9),
  title: 'Long',
  items: [anItem(9, 'Notes', { description: 'x'.repeat(length) })],
});
const revisionOf = (place: number): number | undefined =>
  readKeptEdit(ADMIN, course(place))?.revision;

/** A tab of its own, with room for so many characters. */
function tab(room = Number.POSITIVE_INFINITY): void {
  const kept = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > room) {
        throw new DOMException('No room', 'QuotaExceededError');
      }
      kept.set(key, value);
    },
    removeItem: (key: string) => kept.delete(key),
  });
}

beforeEach(() => tab());
afterEach(() => vi.unstubAllGlobals());

describe('the unsaved changes this tab keeps', () => {
  it('keeps those of each course apart', () => {
    keepCourses(2);
    expect(revisionOf(1)).toBe(1);
    expect(revisionOf(2)).toBe(2);
  });

  it('keeps which package a lesson showed, so an upload can still say it', () => {
    const id = '77777777-7777-4777-8777-777777777701';
    const shown = { id, title: 'Height', createdAt: '2026-12-22T10:00:00.000Z' };
    const items = [
      anItem(1, 'Lab', {
        optional: true,
        hidden: true,
        textAbove: 'Read this first.',
        content: { kind: 'scorm' },
        package: shown,
      }),
    ];
    const modules = [
      { id: moduleId(1), title: 'One', hidden: true, textBelow: 'Well done.', items },
    ];
    const show = { do: 'hide', of: 'item', key: items[0]!.id, hidden: false } as const;
    const write = { do: 'write_text', of: 'module', key: moduleId(1), text: null } as const;
    const edit = [show, write].reduce(withChange, editOf(theModules({ modules })));
    keepEdit(ADMIN, course(1), edit);
    expect(readKeptEdit(ADMIN, course(1))).toEqual(edit);
  });

  it('forgets those of one course only', () => {
    keepCourses(2);
    forgetEdit(ADMIN, course(2));
    expect(revisionOf(2)).toBeUndefined();
    expect(revisionOf(1)).toBe(1);
  });

  it('lets the course changed longest ago go once there are too many', () => {
    keepCourses(KEPT_COURSES);
    keepEdit(ADMIN, course(1), changed(1));
    keepEdit(ADMIN, course(KEPT_COURSES + 1), changed(1));
    expect(revisionOf(2)).toBeUndefined();
    expect(revisionOf(1)).toBe(1);
    expect(revisionOf(KEPT_COURSES + 1)).toBe(1);
  });

  it('lets older ones go when the tab has no room for all', () => {
    keepCourses(1);
    const one = window.sessionStorage.getItem('open-lms.course-content.v2') ?? '';
    tab(one.length + 10);
    keepCourses(3);
    expect(revisionOf(3)).toBe(3);
    expect(revisionOf(2)).toBeUndefined();
  });

  it('keeps those of the other courses when those of one are too large for the tab', () => {
    keepCourses(2);
    const two = window.sessionStorage.getItem('open-lms.course-content.v2') ?? '';
    tab(two.length + 10);
    keepCourses(2);
    const tooLarge = editOf(theModules({ modules: [aModuleOf(two.length)] }));
    keepEdit(ADMIN, course(3), tooLarge);
    expect(revisionOf(3)).toBeUndefined();
    expect(revisionOf(2)).toBe(2);
    expect(revisionOf(1)).toBe(1);
  });

  it('shows another person none of them, and keeps none for the first', () => {
    keepCourses(2);
    expect(readKeptEdit(ANOTHER, course(1))).toBeNull();
    expect(revisionOf(2)).toBeUndefined();
  });
});
