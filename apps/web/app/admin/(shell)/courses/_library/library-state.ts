import { LibraryReadListQuery, type LIBRARY_READ_KINDS } from '@open-lms/contracts';
import {
  first,
  parseSearchState,
  readParam,
  refusedSearch,
  type AddressParams,
  type SearchState,
} from '../../../_list/search-state';

export const LIBRARY_PATH = '/admin/courses/library';
export const ARCHIVED_PATH = `${LIBRARY_PATH}?archived=1`;
/** The items, for focus to go to when the card it was on is gone. */
export const LIBRARY_LIST_ID = 'library-items';
/** How many names of a page the writing screen remembers while no answer comes. */
export const MOST_NAMES = 20;
/** Where this tab keeps the trail of pages of the library. */
export const LIBRARY_TRAIL = 'lms_library_trail';
/** Two rows of three. The rest comes when it is asked for. */
export const FIRST_ITEMS = 6;
/** A multiple of the 2 and 3 column grids, so every full page fills its last row. */
export const PAGE_SIZE = 24;
export type LibraryFilterKind = (typeof LIBRARY_READ_KINDS)[number];
export const isPackageLibraryType = (type: LibraryFilterKind | null): boolean =>
  type === 'scorm' || type === 'cmi5';

/** Everything that decides what the library shows. It lives in the address. */
export interface LibraryState extends SearchState {
  type: LibraryFilterKind | null;
  /** Every item, page by page, in place of the first few. */
  all: boolean;
  /** What was put away, in place of what is offered. */
  archived: boolean;
}

const { search, cursor, kind } = LibraryReadListQuery.shape;

export const parseLibraryState = (params: AddressParams): LibraryState => {
  const { q, after } = parseSearchState(params, { q: search, cursor });
  // Only the full list has pages, so an address with a page is one of it.
  const all = first(params.show) === 'all' || after !== null;
  const archived = first(params.archived) === '1';
  return { q, after, all, archived, type: readParam(kind, params.type) };
};

export const librarySearchRefused = (params: AddressParams): boolean =>
  refusedSearch(search, params);

const query = (entries: readonly [string, string | null][]): string =>
  new URLSearchParams(
    entries.filter((entry): entry is [string, string] => entry[1] !== null),
  ).toString();

/** The address of the library in this state. */
export function libraryHref({ q, type, after, all, archived }: LibraryState): string {
  const asked = query([
    ['q', q],
    ['type', type],
    ['archived', archived ? '1' : null],
    ['show', all ? 'all' : null],
    ['after', after],
  ]);
  return asked === '' ? LIBRARY_PATH : `${LIBRARY_PATH}?${asked}`;
}

/** The first items of one type, or of any, with only this search on. */
export const kindHref = (asked: Pick<LibraryState, 'type' | 'q'>): string =>
  libraryHref({ ...asked, after: null, all: false, archived: false });

/** The query the API is asked with: the same state, one page. */
export const libraryApiQuery = ({ q, type, after, all, archived }: LibraryState): string =>
  query([
    ['search', q],
    ['kind', type],
    ['archived', archived ? 'true' : null],
    ['cursor', after],
    ['limit', String(all ? PAGE_SIZE : FIRST_ITEMS)],
  ]);

/** Whether the library has anything put away: one item of it is enough to know. */
export const ANY_ARCHIVED_QUERY = 'archived=true&limit=1';

/** A new search or type starts again with the first few. */
export const withFilters = (
  state: LibraryState,
  change: Partial<Pick<LibraryState, 'q' | 'type' | 'archived'>>,
): LibraryState => ({ ...state, ...change, after: null, all: false });

export const isFiltered = ({ q, type }: LibraryState): boolean => q !== null || type !== null;
