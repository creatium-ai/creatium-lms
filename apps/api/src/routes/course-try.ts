import { type CreateCourseBody } from '@open-lms/contracts';
import {
  createCourse,
  createCourseOnce,
  type AuditActor,
  type CourseContentValues,
  type CourseRow,
  type Database,
  type NewCourse,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchTool } from './course-content.js';

const newCourse = (body: CreateCourseBody, content: CourseContentValues | null): NewCourse => ({
  title: body.title,
  description: body.description || null,
  objectives: body.objectives,
  category: body.category || null,
  content,
  thumbnailUrl: body.thumbnailUrl,
  coverPhoto: body.coverPhoto,
  inOrder: body.inOrder,
  outlineLayout: body.outlineLayout,
});

/** The course of this request, new or, for a try sent again, the one that is there. */
export async function courseOfRequest(
  db: Database,
  actor: AuditActor,
  body: CreateCourseBody,
  content: CourseContentValues | null,
): Promise<{ course: CourseRow; isNew: boolean }> {
  const { key } = body;
  const sent = newCourse(body, content);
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
