import { CourseBackupsQuery } from '@open-lms/contracts';
import {
  first,
  parseSearchState,
  refusedSearch,
  searchHref,
  type AddressParams,
  type SearchState,
} from '../../../_list/search-state';

export const COURSE_FILES_PATH = '/admin/settings/course-files';
/** Where this tab keeps the trail of pages of the list. */
export const FILES_TRAIL = 'lms_course_files_trail';
const PAGE_SIZE = 25;
const API = '/admin-api/course-backups';

const { search, cursor } = CourseBackupsQuery.shape;

export const parseFilesState = (params: AddressParams): SearchState =>
  parseSearchState(params, { q: search, cursor });
export const filesSearchRefused = (params: AddressParams): boolean => refusedSearch(search, params);
export const filesHref = (state: SearchState): string => searchHref(COURSE_FILES_PATH, state);

/** The API reads the search as `search`. */
export function filesQuery({ q, after }: SearchState): string {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (q !== null) {
    query.set('search', q);
  }
  if (after !== null) {
    query.set('cursor', after);
  }
  return query.toString();
}

/** One file. No page: the browser saves it. */
export const downloadPath = (id: string): string => `${API}/${encodeURIComponent(id)}/file`;
export const restorePath = (id: string, key: string): string =>
  `${API}/${encodeURIComponent(id)}/restore?${new URLSearchParams({ key }).toString()}`;

/** Back on this page, with the reason why there is no file. */
export const notDownloadedPath = (code: string): string =>
  `${COURSE_FILES_PATH}?download=${encodeURIComponent(code)}`;
export const downloadRefusal = ({ download }: AddressParams): string | null =>
  first(download) ?? null;
