// @vitest-environment node
import { GroupsQuery } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import {
  numberedApiQuery,
  numberedHref,
  parseNumberedSearch,
  withSearch,
  type NumberedSearch,
} from '../numbered-search';

const THIRD: NumberedSearch = { q: 'road', after: 'c3', page: 3, size: 25 };
const href = (state: NumberedSearch): string => numberedHref('/list', state);

describe('a list with a search and page numbers', () => {
  it('reads back the address it wrote', () => {
    expect(href(THIRD)).toBe('/list?q=road&after=c3&size=25&page=3');
    const params = { q: 'road', after: 'c3', size: '25', page: '3' };
    expect(parseNumberedSearch(params, GroupsQuery.shape)).toEqual(THIRD);
  });

  it('has a short address for the first page of everything', () => {
    const first = parseNumberedSearch({}, GroupsQuery.shape);
    expect(first).toEqual({ q: null, after: null, page: null, size: 50 });
    expect(href(first)).toBe('/list');
  });

  it('starts a new search at its first page, with as many rows to a page', () => {
    expect(href(withSearch(THIRD, 'hill'))).toBe('/list?q=hill&size=25');
    expect(href(withSearch(THIRD, null))).toBe('/list?size=25');
  });

  it('asks the API for one page and how many rows there are', () => {
    expect(numberedApiQuery(THIRD)).toBe('q=road&cursor=c3&limit=25&total=true');
  });
});
