import { firstPage, numberEntries, readNumbers, type Numbered } from './page-numbers';
import {
  parseSearchState,
  searchApiQuery,
  searchHref,
  type AddressParams,
  type SearchShapes,
  type SearchState,
} from './search-state';

/** A list with a search and page numbers. It lives in the address. */
export interface NumberedSearch extends SearchState, Numbered {}

export function parseNumberedSearch(params: AddressParams, shapes: SearchShapes): NumberedSearch {
  const search = parseSearchState(params, shapes);
  return { ...search, ...readNumbers(params, search.after) };
}

/** The address of the list at `path` in this state. */
export function numberedHref(path: string, state: NumberedSearch): string {
  const numbers = new URLSearchParams(numberEntries(state)).toString();
  const href = searchHref(path, state);
  if (numbers === '') {
    return href;
  }
  return `${href}${href === path ? '?' : '&'}${numbers}`;
}

/** The query the API is asked with: one page, and how many rows all pages have. */
export const numberedApiQuery = (state: NumberedSearch): string =>
  `${searchApiQuery(state, state.size)}&total=true`;

/** The first page of another search, or of everything, with as many rows to a page as now. */
export const withSearch = (state: NumberedSearch, q: string | null): NumberedSearch => ({
  ...firstPage(state),
  q,
});
