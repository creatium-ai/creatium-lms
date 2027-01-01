import 'server-only';
import { CourseParams } from '@open-lms/contracts';
import { fetchGradebookCsv } from '../../../../../../_api/course-grades';
import type { Me } from '../../../../../../_api/me';
import type { RouteParams } from '../../../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../../../_guard/csv-answer';

const NOT_FOUND = 404;

/** Everyone in the course's gradebook as a file; a failure is its status and no more. */
export async function exportGradebook(
  _query: URLSearchParams,
  _me: Me,
  params: RouteParams,
): Promise<Response> {
  const course = CourseParams.safeParse({ courseId: (await params).id });
  return course.success
    ? csvAnswer(await fetchGradebookCsv(course.data.courseId), 'gradebook.csv')
    : noFile(NOT_FOUND);
}
