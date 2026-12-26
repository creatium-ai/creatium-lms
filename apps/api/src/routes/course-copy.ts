import { CopyCourseBody, Course, CourseParams } from '@open-lms/contracts';
import { copyCourse, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { describeCourse } from './course-answers.js';
import { logCreated } from './course-content.js';
import { noSuchCourse } from './course-shapes.js';

const copyDeleted = (): ApiError =>
  new ApiError('conflict', 'The copy made by that press has been deleted', [
    { path: 'body.key', message: 'Send another key to make a new copy' },
  ]);

/** A draft with all that is in the course, and nothing of its learners. */
export function registerCourseCopyRoute(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/courses/:courseId/copy',
    access: 'courses.manage',
    params: CourseParams,
    body: CopyCourseBody,
    response: Course,
    status: 201,
    errors: ['company_storage_limit'],
    handler: async ({ principal, requestId, params, body, log }) => {
      const actor = actorOf(principal, requestId);
      const copy = await copyCourse(db(), actor, params.courseId, body.key);
      if (!copy) {
        throw noSuchCourse();
      }
      if (copy === 'copy_deleted') {
        throw copyDeleted();
      }
      if (copy.isNew) {
        logCreated(log, copy.course);
      }
      return describeCourse(db(), copy.course);
    },
  });
}
