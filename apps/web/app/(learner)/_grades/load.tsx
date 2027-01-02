import 'server-only';
import { fetchMyGrades } from '../../_api/course-grades';
import { CourseGrades } from './CourseGrades';

/** The learner's grades under a course that gives one. A failed read never costs them the course. */
export async function loadMyGrades(courseId: string) {
  const answer = await fetchMyGrades(courseId);
  return answer.ok && answer.data.enabled ? <CourseGrades grades={answer.data} /> : null;
}
