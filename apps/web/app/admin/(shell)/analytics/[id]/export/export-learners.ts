import 'server-only';
import { CourseParams, LearnersFileQuery } from '@open-lms/contracts';
import { fetchLearnersCsv } from '../../../../../_api/courses';
import type { Me } from '../../../../../_api/me';
import type { RouteParams } from '../../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../../_guard/csv-answer';
import { paramsOf } from '../../../../_list/search-state';
import { amongOf, amongQuery, statusOf } from '../../../courses/_learners/learner-filter';

const BAD_REQUEST = 400;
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
  const address = paramsOf(query);
  const asked = LearnersFileQuery.safeParse({
    status: statusOf(address.status),
    ...amongQuery(amongOf(address)),
    fields: address.fields,
  });
  if (!asked.success) {
    return noFile(BAD_REQUEST);
  }
  const answer = await fetchLearnersCsv(course.data.courseId, asked.data);
  return csvAnswer(answer, 'learners.csv');
}
