import { GradebookQuery } from '@open-lms/contracts';
import {
  parseSearchState,
  refusedSearch,
  searchHref,
  type AddressParams,
  type SearchState,
} from '../../../_list/search-state';
import { PROGRESS_PATH } from '../_list/list-state';

const { search, cursor } = GradebookQuery.shape;
export const PAGE_SIZE = 25;

export const gradebookPath = (courseId: string): string =>
  `${PROGRESS_PATH}/${encodeURIComponent(courseId)}/gradebook`;
export const importPath = (courseId: string): string => `${gradebookPath(courseId)}/import`;
export const gradebookHref = (courseId: string, state: SearchState): string =>
  searchHref(gradebookPath(courseId), state);
export const parseGradebook = (params: AddressParams): SearchState =>
  parseSearchState(params, { q: search, cursor });
export const gradebookSearchRefused = (params: AddressParams): boolean =>
  refusedSearch(search, params);

/** The query the API is asked with. It names its search in full. */
export function gradebookApiQuery({ q, after }: SearchState): string {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (q !== null) {
    query.set('search', q);
  }
  if (after !== null) {
    query.set('cursor', after);
  }
  return query.toString();
}
