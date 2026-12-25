import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editOf } from '../edit';
import { forgetEdit, keepEdit, KEPT_COURSES, readKeptEdit } from '../kept-edit';
import { theModules } from '../../../../../../test/modules';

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

  it('shows another person none of them, and keeps none for the first', () => {
    keepCourses(2);
    expect(readKeptEdit(ANOTHER, course(1))).toBeNull();
    expect(revisionOf(2)).toBeUndefined();
  });
});
