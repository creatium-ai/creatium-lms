import {
  AnnouncementParams,
  AnnouncementsQuery,
  CourseAnnouncement,
  CourseAnnouncements,
  CourseParams,
  CreateAnnouncementBody,
  EditAnnouncementBody,
  isCursorTime,
  LearnerAnnouncements,
  permissionsOf,
  SEES_ANNOUNCEMENT_COUNTS,
  SENDS_ANNOUNCEMENTS,
} from '@open-lms/contracts';
import {
  type AnnouncementForAuthor,
  createAnnouncement,
  DAILY_NOTIFICATIONS,
  type Database,
  deleteAnnouncement,
  editAnnouncement,
  listAnnouncements,
  myAnnouncements,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { noSuchCourse } from './course-shapes.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/announcements';
const ONE = `${PATH}/:announcementId`;
const policy = peoplePolicy(ACCESS);
/** For one that is also sent. Asked inside the change, like the other. */
const sendPolicy: typeof policy = {
  ...policy,
  mayAct: (roles) => SENDS_ANNOUNCEMENTS.every((one) => permissionsOf(roles).includes(one)),
};
type UseDb = () => Database;

const Cursor = z.strictObject({ at: z.string().refine(isCursorTime), id: z.guid() });
const page = ({ limit, cursor }: AnnouncementsQuery) => ({
  limit: limit + 1,
  after: decodeCursor(Cursor, cursor),
});

function answer<T extends { id: string; createdAt: string }>(rows: T[] | undefined, limit: number) {
  if (!rows) {
    throw noSuchCourse();
  }
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    last && rows.length > limit ? encodeCursor({ at: last.createdAt, id: last.id }) : null;
  return { items, nextCursor };
}

/** How many got and opened one is progress. Units alone do not count here. */
function toAuthor(row: AnnouncementForAuthor, { permissions }: Principal): CourseAnnouncement {
  return row.sent && !SEES_ANNOUNCEMENT_COUNTS.some((one) => permissions.includes(one))
    ? { ...row, sent: { at: row.sent.at } }
    : row;
}

const CREATE_REFUSED = {
  not_allowed: () => refusalOf('not_allowed'),
  not_found: noSuchCourse,
  not_published: () =>
    new ApiError('conflict', 'Publish the course before you send a notification about it', [
      { path: 'body.notify', message: 'The course is not published' },
    ]),
  limit: () =>
    new ApiError(
      'too_many_requests',
      `Your company can create up to ${DAILY_NOTIFICATIONS} notifications per UTC day`,
    ),
  differs: () =>
    new ApiError('conflict', 'It was added before, and is not what this asks for', [
      { path: 'body.id', message: 'Already used, with other words or sent otherwise' },
    ]),
  taken: () => new ApiError('conflict', 'This announcement was deleted, or its id is in use'),
} as const;

const refused = (reason: 'not_allowed' | 'not_found') =>
  reason === 'not_allowed'
    ? refusalOf(reason)
    : new ApiError(reason, 'There is no such announcement');

function registerReads(api: Api, db: UseDb): void {
  /** All announcements of a course, newest first, with what came of those that were sent. */
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    query: AnnouncementsQuery,
    response: CourseAnnouncements,
    errors: ['not_found'],
    handler: async ({ principal, params, query }) => {
      const key = { organisationId: principal.organisationId, courseId: params.courseId };
      const rows = await listAnnouncements(db(), key, page(query));
      return answer(
        rows?.map((row) => toAuthor(row, principal)),
        query.limit,
      );
    },
  });

  /** The same for a learner. Only for as long as they have the course and it is published. */
  api.route({
    method: 'get',
    path: `/me${PATH}`,
    access: 'signed-in',
    params: CourseParams,
    query: AnnouncementsQuery,
    response: LearnerAnnouncements,
    errors: ['not_found'],
    handler: async ({ principal, params, query }) => {
      const { organisationId, id: userId } = principal;
      const key = { organisationId, userId, courseId: params.courseId };
      return answer(await myAnnouncements(db(), key, page(query)), query.limit);
    },
  });
}

function registerCreate(api: Api, db: UseDb): void {
  /**
   * Asked again with the same id, it answers the one that is there and sends nothing. It refuses
   * when something else is asked for by then, so that nobody takes a change for saved.
   */
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    body: CreateAnnouncementBody,
    response: CourseAnnouncement,
    status: 201,
    errors: ['not_found', 'conflict', 'too_many_requests'],
    handler: async ({ principal, requestId, params, body }) => {
      const wanted = { ...body, courseId: params.courseId };
      const actor = actorOf(principal, requestId);
      const result = await createAnnouncement(
        db(),
        actor,
        body.notify ? sendPolicy : policy,
        wanted,
      );
      if (result.status !== 'saved') {
        throw CREATE_REFUSED[result.status]();
      }
      return toAuthor(result.announcement, principal);
    },
  });
}

function registerChanges(api: Api, db: UseDb): void {
  /** Changes what the course page says. It never sends anything. */
  api.route({
    method: 'put',
    path: ONE,
    access: ACCESS,
    params: AnnouncementParams,
    body: EditAnnouncementBody,
    response: CourseAnnouncement,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const key = { courseId: params.courseId, id: params.announcementId };
      const actor = actorOf(principal, requestId);
      const result = await editAnnouncement(db(), actor, policy, { ...key, ...body });
      if (result.status === 'changed_meanwhile') {
        throw changedMeanwhile('this announcement', result.fields);
      }
      if (result.status !== 'saved') {
        throw refused(result.status);
      }
      return toAuthor(result.announcement, principal);
    },
  });

  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: AnnouncementParams,
    response: z.undefined(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params }) => {
      const key = { courseId: params.courseId, id: params.announcementId };
      const result = await deleteAnnouncement(db(), actorOf(principal, requestId), policy, key);
      if (result !== 'deleted') {
        throw refused(result);
      }
      return undefined;
    },
  });
}

export function registerCourseAnnouncementRoutes(api: Api, db: UseDb): void {
  registerReads(api, db);
  registerCreate(api, db);
  registerChanges(api, db);
}
