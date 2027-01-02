import 'server-only';
import { CourseListQuery } from '@open-lms/contracts';
import { fetchReportCourses } from '../../../../../_api/courses';

export interface CourseOption {
  id: string;
  title: string;
}
export type CoursesFound =
  { kind: 'found'; courses: CourseOption[]; next: string | null } | { kind: 'failed' };

const { search, cursor } = CourseListQuery.shape;

/** The courses this person may report on whose title holds what was typed. */
export async function findReportCourses(params: URLSearchParams): Promise<CoursesFound> {
  const typed = params.get('q')?.trim() ?? '';
  const after = params.get('after');
  const isAsked =
    (typed === '' || search.safeParse(typed).success) &&
    (after === null || cursor.safeParse(after).success);
  if (!isAsked) {
    return { kind: 'failed' };
  }
  const query = new URLSearchParams({
    ...(typed !== '' && { search: typed }),
    ...(after !== null && { cursor: after }),
  });
  const answer = await fetchReportCourses(query.toString());
  return answer.ok
    ? {
        kind: 'found',
        courses: answer.data.items.map(({ id, title }) => ({ id, title })),
        next: answer.data.nextCursor,
      }
    : { kind: 'failed' };
}
