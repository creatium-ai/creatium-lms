import {
  CourseParams,
  DeletedCourse,
  ForGoodQuery,
  type RestorableCourse,
  RestorableCourseList,
  RestorableCoursesQuery,
  RestoreCourseQuery,
  RestoredCourse,
} from '@open-lms/contracts';
import {
  type Database,
  type DeletedCourseRow,
  deleteCourseForGood,
  type ForGoodResult,
  listDeletedCourses,
  restoreCourse,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { allows, type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { describeCourse } from './course-answers.js';
import { EnrolmentListKey, iso } from './course-shapes.js';

const ACCESS = 'courses.manage';
const READ_PEOPLE = 'people.read';
const DELETED = '/deleted-courses';
const ONE = `${DELETED}/:courseId`;

const noSuchDeletedCourse = (): ApiError =>
  new ApiError('not_found', 'There is no such deleted course. It may be back, or gone for good.');

const REFUSED: Record<Exclude<ForGoodResult, 'deleted'>, () => ApiError> = {
  not_found: noSuchDeletedCourse,
  has_enrolments: () =>
    new ApiError('conflict', 'People are enrolled in this course. Restore it instead.'),
  deleted_again: () =>
    new ApiError(
      'conflict',
      'This course was restored and deleted again since you saw it. Look at it again.',
      [{ path: 'query.deletion', message: 'This is not its latest deletion' }],
    ),
};

const toRestorable = ({ deletedAt, keptUntil, ...course }: DeletedCourseRow): RestorableCourse => ({
  ...course,
  deletedAt: iso(deletedAt),
  keptUntil: iso(keptUntil),
});

function registerList(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: DELETED,
    access: ACCESS,
    query: RestorableCoursesQuery,
    response: RestorableCourseList,
    handler: async ({ principal, query: { cursor, ...asked } }) => {
      const { organisationId } = principal;
      const after = decodeCursor(EnrolmentListKey, cursor);
      const mayReadPeople = allows(READ_PEOPLE, principal);
      const filter = { ...asked, organisationId, mayReadPeople, after };
      const page = await listDeletedCourses(db(), filter);
      return { items: page.items.map(toRestorable), nextCursor: encodeCursor(page.next) };
    },
  });
}

function registerRestore(api: Api, db: () => Database): void {
  /** It comes back as a draft, with everything that was in it. */
  api.route({
    method: 'post',
    path: `${ONE}/restore`,
    access: ACCESS,
    params: CourseParams,
    query: RestoreCourseQuery,
    response: RestoredCourse,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params: { courseId }, query, requestId, log }) => {
      const actor = actorOf(principal, requestId);
      const result = await restoreCourse(db(), actor, courseId, query.deletion);
      if (result.status !== 'restored') {
        throw REFUSED[result.status]();
      }
      const { course, lost, toolRemoved, lessonsWithoutTool } = result;
      log({ level: 'info', msg: 'deleted course restored', courseId: course.id });
      const described = await describeCourse(db(), course);
      return { course: described, lost, toolRemoved, lessonsWithoutTool };
    },
  });
}

/** The deleted courses, which nothing else of the API finds. */
export function registerDeletedCourses(api: Api, db: () => Database): void {
  registerList(api, db);
  registerRestore(api, db);

  /** For good, without waiting for the clean-up. */
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: CourseParams,
    query: ForGoodQuery,
    response: DeletedCourse,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params: { courseId }, query, requestId, log }) => {
      const actor = actorOf(principal, requestId);
      const result = await deleteCourseForGood(db(), actor, courseId, query.deletion);
      if (result !== 'deleted') {
        throw REFUSED[result]();
      }
      log({ level: 'info', msg: 'deleted course removed for good', courseId });
      return { id: courseId };
    },
  });
}
