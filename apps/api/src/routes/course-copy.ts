import { Course, CourseParams } from '@open-lms/contracts';
import { copyCourse, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { describeCourse } from './course-answers.js';
import { logCreated } from './course-content.js';
import { noSuchCourse } from './course-shapes.js';

/** A draft with all that is in the course, and nothing of its learners. */
export function registerCourseCopyRoute(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/courses/:courseId/copy',
    access: 'courses.manage',
    params: CourseParams,
    response: Course,
    status: 201,
    errors: ['company_storage_limit'],
    handler: async ({ principal, requestId, params, log }) => {
      const course = await copyCourse(db(), actorOf(principal, requestId), params.courseId);
      if (!course) {
        throw noSuchCourse();
      }
      logCreated(log, course);
      return describeCourse(db(), course);
    },
  });
}
