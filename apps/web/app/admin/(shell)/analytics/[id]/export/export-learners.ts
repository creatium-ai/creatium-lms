import 'server-only';
import { CourseParams } from '@open-lms/contracts';
import { fetchLearnersCsv } from '../../../../../_api/courses';
import type { Me } from '../../../../../_api/me';
import type { RouteParams } from '../../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../../_guard/csv-answer';
import { amongOf, amongQuery, statusOf } from '../../../courses/_learners/learner-filter';

const FORBIDDEN = 403;
const NOT_FOUND = 404;

export const exportRefused = (): Response => noFile(FORBIDDEN);

/** The learners the page's address stands for, as a file; a failure is its status and no more. */
export async function exportLearners(
  query: URLSearchParams,
  _me: Me,
  params: RouteParams,
): Promise<Response> {
  const course = CourseParams.safeParse({ courseId: (await params).id });
  if (!course.success) {
    return noFile(NOT_FOUND);
  }
  const among = amongOf({ team: query.get('team'), group: query.get('group') });
  const asked = { status: statusOf(query.get('status')), ...amongQuery(among) };
  const answer = await fetchLearnersCsv(course.data.courseId, asked);
  return csvAnswer(answer, 'learners.csv');
}
