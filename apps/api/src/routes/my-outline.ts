import { CourseParams, MyOutline } from '@open-lms/contracts';
import { type Database, findMyOutline, type MyItem } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { isoOrNull, noSuchCourse, toAttemptProgressOrNull } from './course-shapes.js';
import { toAccessDay, toByHand, toPathDay } from './course-days.js';
import { REFUSED } from './learning-refusals.js';

const toItem = (item: MyItem) => ({ ...item, attempt: toAttemptProgressOrNull(item.attempt) });

export function registerMyOutline(api: Api, db: () => Database): void {
  /** What one of my courses is made of. It only reads: nothing starts and nothing completes. */
  api.route({
    method: 'get',
    path: '/me/courses/:courseId/outline',
    access: 'signed-in',
    params: CourseParams,
    response: MyOutline,
    handler: async ({ principal, params }) => {
      const { organisationId, id: userId } = principal;
      const result = await findMyOutline(db(), { organisationId, userId, ...params });
      if (result.status !== 'found') {
        throw result.status === 'not_found' ? noSuchCourse() : REFUSED[result.status]();
      }
      const { course, modules, itemCounts } = result.outline;
      return {
        courseId: course.course.id,
        title: course.course.title,
        objectives: course.course.objectives,
        coverPhoto: course.course.coverPhoto,
        coverVersion: course.course.coverVersion,
        state: course.state,
        ...(course.renewing ? { renewing: true } : {}),
        completedAt: isoOrNull(course.completedAt),
        ...toByHand(course),
        dueAt: isoOrNull(course.dueAt),
        ...toPathDay(course),
        ...toAccessDay(course),
        available: course.available,
        itemCounts,
        outlineLayout: course.course.outlineLayout,
        attempt: toAttemptProgressOrNull(course.attempt),
        modules: modules.map((module) => ({ ...module, items: module.items.map(toItem) })),
      };
    },
  });
}
