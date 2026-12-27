import 'server-only';
import { cutText, MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { fetchReportCourses } from '../../../../_api/courses';
import type { LearnerCounts } from './model';

const PAGE_SIZE = '100';
/** Enough for a thousand courses. One beyond that is shown without its numbers. */
const MOST_PAGES = 10;

/** The numbers of courses, by their id. */
export type Counts = ReadonlyMap<string, LearnerCounts>;

/**
 * How many learners each of these courses has, by id, in the list that `asked` narrows. A course
 * whose numbers could not be read is left out.
 */
async function loadCounts(ids: readonly string[], asked: URLSearchParams): Promise<Counts> {
  const wanted = new Set(ids);
  const found = new Map<string, LearnerCounts>();
  asked.set('limit', PAGE_SIZE);
  for (let page = 0; page < MOST_PAGES && found.size < wanted.size; page += 1) {
    const answer = await fetchReportCourses(asked.toString());
    if (!answer.ok) {
      return found;
    }
    for (const { id, learners, completed } of answer.data.items) {
      if (wanted.has(id)) {
        found.set(id, { learners, completed });
      }
    }
    if (answer.data.nextCursor === null) {
      return found;
    }
    asked.set('cursor', answer.data.nextCursor);
  }
  return found;
}

/** The numbers of these drafts. `query` narrows the list they are looked up in, as the API is asked. */
export function loadDraftCounts(ids: readonly string[], query: string): Promise<Counts> {
  const asked = new URLSearchParams(query);
  asked.set('published', 'false');
  return loadCounts(ids, asked);
}

/** The numbers of these courses, drafts or not: one request for a page of them. */
export const loadListCounts = (ids: readonly string[], query: string): Promise<Counts> =>
  loadCounts(ids, new URLSearchParams(query));

/** The numbers of one course, which the API lists by its title. Null when they are not known. */
export async function loadCountsOf(
  course: Pick<Course, 'id' | 'title' | 'published'>,
): Promise<LearnerCounts | null> {
  const asked = new URLSearchParams({
    search: cutText(course.title, MAX_SEARCH_LENGTH),
    published: String(course.published),
  });
  return (await loadCounts([course.id], asked)).get(course.id) ?? null;
}
