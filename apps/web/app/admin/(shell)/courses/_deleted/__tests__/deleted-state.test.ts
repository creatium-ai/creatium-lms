import { RestorableCoursesQuery } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { coursesHref, deletedHref, deletedQuery } from '../deleted-state';

const asked = (state: Parameters<typeof deletedQuery>[0]) =>
  RestorableCoursesQuery.parse(Object.fromEntries(new URLSearchParams(deletedQuery(state))));

describe('the addresses of the deleted courses', () => {
  it('ask the API for one page, with the search and the place in the names it reads', () => {
    const cursor = 'AbC-1';
    expect(asked({ q: 'fire', after: cursor })).toEqual({ search: 'fire', cursor, limit: 25 });
    expect(asked({ q: null, after: null })).toEqual({ limit: 25 });
  });

  it('keep the search on the way there and back, and the page only there', () => {
    const state = { q: 'fire', after: 'page-2' };
    expect(deletedHref(state)).toBe('/admin/courses/deleted?q=fire&after=page-2');
    expect(coursesHref(state)).toBe('/admin/courses?q=fire');
  });
});
