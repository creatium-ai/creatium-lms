import { RestorableCoursesQuery } from '@open-lms/contracts';
import {
  parseSearchState,
  refusedSearch,
  searchHref,
  type AddressParams,
  type SearchState,
} from '../../../_list/search-state';
import { COURSES_PATH } from '../_list/list-state';

export const DELETED_PATH = `${COURSES_PATH}/deleted`;
/** Where this tab keeps the trail of pages of the list. */
export const DELETED_TRAIL = 'lms_deleted_courses_trail';
const PAGE_SIZE = 25;

const { search, cursor } = RestorableCoursesQuery.shape;

export const parseDeletedState = (params: AddressParams): SearchState =>
  parseSearchState(params, { q: search, cursor });

export const deletedSearchRefused = (params: AddressParams): boolean =>
  refusedSearch(search, params);

export const deletedHref = (state: SearchState): string => searchHref(DELETED_PATH, state);

/** The way back: the courses, with the search the person came with or made here. */
export const coursesHref = ({ q }: SearchState): string =>
  searchHref(COURSES_PATH, { q, after: null });

/** The API reads the search of courses as `search`. */
export function deletedQuery({ q, after }: SearchState): string {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (q !== null) {
    query.set('search', q);
  }
  if (after !== null) {
    query.set('cursor', after);
  }
  return query.toString();
}
