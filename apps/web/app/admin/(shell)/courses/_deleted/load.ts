import 'server-only';
import { fetchDeletedCourses } from '../../../../_api/deleted-courses';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import type { SearchState } from '../../../_list/search-state';
import type { RestorableCourse } from '@open-lms/contracts';
import { deletedQuery } from './deleted-state';

export type DeletedView = PageLoad<SearchState, RestorableCourse>;

/** The deleted courses for the state in the address, or the reason there are none. */
export const loadDeleted = (state: SearchState): Promise<DeletedView> =>
  loadPage(state, (asked) => fetchDeletedCourses(deletedQuery(asked)));
