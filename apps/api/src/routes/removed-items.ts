import {
  CourseModules,
  CourseParams,
  ItemParams,
  type RemovedItem,
  RemovedItemList,
  RemovedItemsQuery,
  RestoreItemQuery,
} from '@open-lms/contracts';
import {
  type Database,
  listRemovedItems,
  type ReadModules,
  type RemovedItemRow,
  restoreItem,
  type RestoreItemRefusal,
  type RestoreItemResult,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { mayOpenAt } from '../lti/opens-at.js';
import { actorOf } from '../people/answer.js';
import { toCourseModules } from './course-modules.js';
import { EnrolmentListKey, iso, noSuchCourse, notOpenable, toolRemoved } from './course-shapes.js';
import { REFUSALS as SAVE_REFUSALS } from './module-refusals.js';
import { seesPeople } from './people-rules.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/removed-items';

/** `path` names what is in the way, for a page that says it in its own words. */
const conflict = (path: string, message: string) => () =>
  new ApiError('conflict', message, [{ path, message }]);

const REFUSALS: Record<RestoreItemRefusal, () => ApiError> = {
  not_found: noSuchCourse,
  published_meanwhile: () =>
    new ApiError('conflict', 'This course is published, so the lesson was not restored', [
      {
        path: 'query.wasPublished',
        message: 'Confirm that the lesson will be visible to learners',
      },
    ]),
  item_not_found: () =>
    new ApiError('not_found', 'There is no such removed lesson. It may be back, or gone for good.'),
  removed_again: () =>
    new ApiError(
      'conflict',
      'This lesson was restored and removed again since you saw it. Look at it again.',
      [{ path: 'query.removal', message: 'This is not its latest removal' }],
    ),
  module_full: conflict(
    'moduleId',
    'The last module is full. Add a module after it, or make room in it',
  ),
  course_full: conflict('courseId', 'This course is full. Take another lesson out first'),
  required_lesson: SAVE_REFUSALS.required_lesson,
  not_launchable: conflict(
    'durationSeconds',
    'This course is published, and this video has no length yet',
  ),
};

function restored(result: RestoreItemResult): ReadModules {
  if (result.status === 'restored') {
    return result.course;
  }
  if (result.status === 'not_openable') {
    throw notOpenable(result.item);
  }
  throw result.status === 'tool_removed' ? toolRemoved(result.item) : REFUSALS[result.status]();
}

const toRemoved = ({ removedAt, keptUntil, ...item }: RemovedItemRow): RemovedItem => ({
  ...item,
  removedAt: iso(removedAt),
  keptUntil: iso(keptUntil),
});

/** The lessons taken out of a course, which can come back for a month. */
export function registerRemovedItems(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    query: RemovedItemsQuery,
    response: RemovedItemList,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params, query: { cursor, limit } }) => {
      const after = decodeCursor(EnrolmentListKey, cursor);
      const page = await listRemovedItems(db(), { ...params, organisationId, after, limit });
      if (!page) {
        throw noSuchCourse();
      }
      return { items: page.items.map(toRemoved), nextCursor: encodeCursor(page.next) };
    },
  });

  /** It goes to the end of the last module, with what people did in it. */
  api.route({
    method: 'post',
    path: `${PATH}/:itemId/restore`,
    access: ACCESS,
    params: ItemParams,
    query: RestoreItemQuery,
    response: CourseModules,
    errors: ['not_found', 'conflict', 'item_not_openable'],
    handler: async ({ principal, params, query, requestId, log }) => {
      const { removal, wasPublished } = query;
      const place = {
        ...params,
        removal,
        ...(wasPublished === undefined ? {} : { wasPublished }),
      };
      const result = await restoreItem(db(), actorOf(principal, requestId), place, mayOpenAt(lti));
      const course = restored(result);
      log({ level: 'info', msg: 'removed lesson restored', ...params });
      return toCourseModules(db(), principal.organisationId, course, seesPeople(principal));
    },
  });
}
