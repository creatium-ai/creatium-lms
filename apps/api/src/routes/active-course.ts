import { ActiveCourse, ActiveCourseBody } from '@open-lms/contracts';
import { pickActiveCourse, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { noSuchCourse } from './course-shapes.js';

/** Which course the home and the list open on. The person is the one signed in, never one named. */
export function registerActiveCourse(api: Api, db: () => Database): void {
  api.route({
    method: 'put',
    path: '/me/active-course',
    access: 'signed-in',
    body: ActiveCourseBody,
    response: ActiveCourse,
    errors: ['not_found'],
    handler: async ({ principal, body: { courseId }, log }) => {
      const learner = { organisationId: principal.organisationId, userId: principal.id };
      // The same answer for each course they cannot open, so nobody learns which ones there are.
      if (!(await pickActiveCourse(db(), { ...learner, courseId }))) {
        throw noSuchCourse();
      }
      log({ level: 'info', msg: 'active course picked', courseId });
      return { courseId };
    },
  });
}
