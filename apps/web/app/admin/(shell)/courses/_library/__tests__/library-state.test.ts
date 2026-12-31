import { describe, expect, it } from 'vitest';
import {
  isFiltered,
  libraryApiQuery,
  libraryHref,
  librarySearchRefused,
  parseLibraryState,
  withFilters,
} from '../library-state';

const FIRST = { q: null, type: null, after: null, all: false, archived: false };

describe('the address of the library', () => {
  it('starts with the first few items', () => {
    expect(parseLibraryState({})).toEqual(FIRST);
    expect(libraryHref(FIRST)).toBe('/admin/courses/library');
    expect(libraryApiQuery(FIRST)).toBe('limit=6');
  });

  it('reads back what it wrote', () => {
    const state = {
      q: 'price talk',
      type: 'coach',
      after: 'abc',
      all: true,
      archived: false,
    } as const;
    const href = libraryHref(state);
    expect(href).toBe('/admin/courses/library?q=price+talk&type=coach&show=all&after=abc');
    expect(parseLibraryState(Object.fromEntries(new URLSearchParams(href.split('?')[1])))).toEqual(
      state,
    );
    expect(libraryApiQuery(state)).toBe('search=price+talk&kind=coach&cursor=abc&limit=24');
  });

  it('keeps that it is what was archived, and asks the API for that', () => {
    const state = { ...FIRST, archived: true };
    expect(libraryHref(state)).toBe('/admin/courses/library?archived=1');
    expect(parseLibraryState({ archived: '1' })).toEqual(state);
    expect(libraryApiQuery(state)).toBe('archived=true&limit=6');
    expect(withFilters({ ...state, all: true }, { archived: false })).toEqual(FIRST);
    expect(isFiltered(state)).toBe(false);
  });

  it('is the full list when it names a page', () => {
    expect(parseLibraryState({ after: 'abc' }).all).toBe(true);
  });

  it('drops what the API would refuse', () => {
    const long = 'x'.repeat(101);
    expect(parseLibraryState({ q: long, type: 'new_kind' })).toEqual(FIRST);
    expect(librarySearchRefused({ q: long })).toBe(true);
    expect(librarySearchRefused({ q: 'price' })).toBe(false);
  });

  it.each(['scorm', 'cmi5'] as const)('round-trips a saved %s filter and its page', (type) => {
    const state = { ...FIRST, type, after: 'abc', all: true, archived: true };
    const url = new URL(libraryHref(state), 'https://lms.example.test');
    expect(parseLibraryState(Object.fromEntries(url.searchParams))).toEqual(state);
    expect(libraryApiQuery(state)).toBe(`kind=${type}&archived=true&cursor=abc&limit=24`);
  });

  it('starts again with the first few after a new search or type', () => {
    const changed = withFilters({ ...FIRST, q: 'a', after: 'abc', all: true }, { type: 'video' });
    expect(changed).toEqual({ ...FIRST, q: 'a', type: 'video' });
    expect([isFiltered(changed), isFiltered(FIRST)]).toEqual([true, false]);
  });
});
