import { describe, expect, it } from 'vitest';
import {
  COURSES_PATH,
  hasFilters,
  listHref,
  OWN_PATH,
  parseListState,
  PROGRESS_PATH,
  searchRefused,
  toApiQuery,
  withFilters,
  type ListState,
} from '../list-state';

const EMPTY: ListState = {
  q: null,
  status: null,
  type: null,
  category: null,
  after: null,
  page: null,
  size: 25,
  look: 'cards',
};

describe('the courses list address', () => {
  it('reads a search, the filters and the page', () => {
    expect(
      parseListState(
        {
          q: ' price ',
          status: 'draft',
          type: 'video',
          category: 'Sales',
          after: 'abc',
          page: '3',
          size: '50',
        },
        OWN_PATH,
      ),
    ).toEqual({
      q: 'price',
      status: 'draft',
      type: 'video',
      category: 'Sales',
      after: 'abc',
      page: 3,
      size: 50,
      look: 'cards',
    });
  });

  it('drops what the API would refuse, so a mistyped address still shows a list', () => {
    expect(
      parseListState({ q: 'x'.repeat(101), status: 'archived', type: 'podcast', after: '' }),
    ).toEqual(EMPTY);
    expect(searchRefused({ q: 'x'.repeat(101) })).toBe(true);
    expect(searchRefused({ q: '   ' })).toBe(false);
    expect(searchRefused({ q: 'price' })).toBe(false);
  });

  it('has no type for courses made of modules, whatever an old address asks', () => {
    expect(parseListState({ type: 'scorm' })).toEqual(EMPTY);
  });

  it('takes the first of a repeated value', () => {
    expect(parseListState({ status: ['published', 'draft'] }).status).toBe('published');
  });

  it('writes the address back, the bare path for no state', () => {
    expect(listHref(EMPTY)).toBe(COURSES_PATH);
    expect(listHref({ ...EMPTY, q: 'a b', status: 'published', after: 'c' })).toBe(
      `${COURSES_PATH}?q=a+b&status=published&after=c`,
    );
  });

  it('keeps the page and its size in the address, 25 when it says none', () => {
    const third = { ...EMPTY, status: 'draft', after: 'c', page: 3, size: 100 } as const;
    const href = `${COURSES_PATH}?status=draft&after=c&size=100&page=3`;
    expect(listHref(third)).toBe(href);
    expect(parseListState({ status: 'draft', after: 'c', size: '100', page: '3' })).toEqual(third);
    expect(parseListState({ size: '24' }).size).toBe(25);
  });

  it('opens a link from before pages had numbers at its place, as a page of no number', () => {
    const saved = parseListState({ q: 'price', after: 'c' });
    expect(saved).toEqual({ ...EMPTY, q: 'price', after: 'c' });
    expect(listHref(saved)).toBe(`${COURSES_PATH}?q=price&after=c`);
  });

  it('keeps the look in the address, cards when it says nothing it knows', () => {
    expect(parseListState({ view: 'list' }).look).toBe('list');
    expect(parseListState({ view: 'tiles' }).look).toBe('cards');
    expect(listHref({ ...EMPTY, look: 'list' })).toBe(`${COURSES_PATH}?view=list`);
  });

  it('starts the progress report as rows', () => {
    expect(parseListState({}, PROGRESS_PATH).look).toBe('list');
    expect(listHref({ ...EMPTY, look: 'list' }, PROGRESS_PATH)).toBe(PROGRESS_PATH);
    expect(listHref(EMPTY, PROGRESS_PATH)).toBe(`${PROGRESS_PATH}?view=cards`);
  });

  it('asks the API in its own words, one page at a time', () => {
    expect(
      toApiQuery({
        q: 'price',
        status: 'published',
        type: 'link',
        category: 'Sales',
        after: 'c',
        page: 2,
        size: 50,
        look: 'list',
      }),
    ).toBe(
      'search=price&published=true&kind=link&category=Sales&includeSubcategories=true&cursor=c&limit=50',
    );
    expect(toApiQuery({ ...EMPTY, status: 'draft' }, false)).toBe(
      'single=false&published=false&limit=25',
    );
  });

  it('asks for the whole branch on every page of the course list', () => {
    const state = parseListState({ category: 'Sales / East', after: 'c' });
    expect(toApiQuery(state, false)).toBe(
      'single=false&category=Sales+%2F+East&includeSubcategories=true&cursor=c&limit=25',
    );
  });

  it('tells the courses without a category from every course', () => {
    const without = parseListState({ category: '' });
    expect(without.category).toBe('');
    expect(hasFilters(without)).toBe(true);
    expect(listHref(without)).toBe(`${COURSES_PATH}?category=`);
    expect(toApiQuery(without)).toBe('category=&limit=25');
  });

  it('starts again at the first page when a search or filter changes', () => {
    const state: ListState = { ...EMPTY, after: 'c', page: 2, size: 100 };
    expect(withFilters(state, { q: 'new' })).toEqual({ ...EMPTY, q: 'new', size: 100 });
    expect(hasFilters(state)).toBe(false);
    expect(hasFilters({ ...EMPTY, type: 'video' })).toBe(true);
  });
});
