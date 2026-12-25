import 'server-only';
import { CourseParams } from '@open-lms/contracts';
import { fetchLearnersCsv } from '../../../../../_api/courses';
import { csvAnswer, noFile } from '../../../../_guard/csv-answer';
import { statusOf } from '../../../courses/_learners/learner-filter';

const NOT_FOUND = 404;

/** The learners the page's address stands for, as a file; a failure is its status and no more. */
export async function exportLearners(id: string, query: URLSearchParams): Promise<Response> {
  const course = CourseParams.safeParse({ courseId: id });
  if (!course.success) {
    return noFile(NOT_FOUND);
  }
  const answer = await fetchLearnersCsv(course.data.courseId, statusOf(query.get('status')));
  return csvAnswer(answer, 'learners.csv');
}
