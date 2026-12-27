import {
  createCourse,
  createCourseOnce,
  type AuditActor,
  type CourseRow,
  type Database,
  type NewCourse,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchTool } from './course-content.js';

/** The course of this request, new or, for a try sent again, the one that is there. */
export async function courseOfRequest(
  db: Database,
  actor: AuditActor,
  key: string | undefined,
  sent: NewCourse,
): Promise<{ course: CourseRow; isNew: boolean }> {
  if (key === undefined) {
    const course = await createCourse(db, actor, sent);
    if (!course) {
      throw noSuchTool();
    }
    return { course, isNew: true };
  }
  const result = await createCourseOnce(db, actor, sent, key);
  if (result === 'deleted') {
    const message = 'The course that was made with this key has been deleted';
    throw new ApiError('conflict', message, [{ path: 'body.key', message }]);
  }
  if (!result) {
    throw noSuchTool();
  }
  return result;
}
