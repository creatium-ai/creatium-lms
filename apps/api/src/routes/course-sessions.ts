import {
  AddSessionDateBody,
  AttendanceMarked,
  ChangeSessionDateBody,
  CourseParams,
  CourseSessions,
  MarkAttendanceBody,
  PageQuery,
  SavedSessionDate,
  SessionDateParams,
  SessionLessonParams,
  SessionPeople,
} from '@open-lms/contracts';
import {
  addSessionDate,
  cancelSessionDate,
  changeSessionDate,
  courseSessions,
  type Database,
  listSessionPeople,
  markAttendance,
  type MarkingResult,
  type PlanResult,
  type UnitScope,
  wholeOrganisation,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Scopes } from '../http/access.js';
import { allows, anyOf, changesOverUnits, overUnits, type Api } from '../http/route.js';
import { hasMeetingRoom, type Meetings, NO_MEETINGS } from '../modules/meetings/settings.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { actorOf } from '../people/answer.js';
import { noSuchCourse } from './course-shapes.js';
import { toDateValues, toSessionLesson, toSessionPerson } from './session-shapes.js';

// Whoever works on the course plans its dates and reads how many people are on each. Who they are,
// and who was there, is for those who see how these people are doing, as in the gradebook. Someone
// who only audits marks nobody.
const PLANS = 'courses.manage';
const FOLLOWS = 'progress.read';
const SEES = overUnits(FOLLOWS);
export const MARKS = changesOverUnits(FOLLOWS);
const PATH = '/courses/:courseId/sessions';
const DATE = '/courses/:courseId/session-dates/:dateId';

/** Every course for an author, and for anyone else those of the people they see. */
function reachOf(principal: Principal, scopes: Scopes): UnitScope {
  return principal.permissions.includes(PLANS)
    ? wholeOrganisation(principal.organisationId)
    : (scopes[FOLLOWS] ?? { organisationId: principal.organisationId, units: [] });
}

const noSuchDate = () => new ApiError('not_found', 'There is no such date');

const NOT_PLANNED: Record<Exclude<PlanResult['status'], 'saved'>, () => ApiError> = {
  not_found: noSuchDate,
  past: () => new ApiError('conflict', 'A date has to start later than now'),
  full: () => new ApiError('conflict', 'This lesson has as many dates to come as it can'),
  taken: () => new ApiError('conflict', 'This date was added already, with something else in it'),
  changed: () => new ApiError('conflict', 'Someone else changed this date'),
  canceled: () => new ApiError('conflict', 'This date was canceled'),
  no_room: () => new ApiError('conflict', 'Your organization has no meeting server connected'),
};

const NOT_MARKED: Record<Exclude<MarkingResult['status'], 'saved'>, () => ApiError> = {
  not_found: () => new ApiError('not_found', 'There is no such person on this date'),
  too_early: () => new ApiError('conflict', 'This date has not begun yet'),
  own: () => new ApiError('forbidden', 'You cannot mark yourself'),
};

function saved(result: PlanResult): SavedSessionDate {
  if (result.status !== 'saved') {
    throw NOT_PLANNED[result.status]();
  }
  return { id: result.dateId };
}

function registerPlanning(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: `${PATH}/:itemId/dates`,
    access: PLANS,
    params: SessionLessonParams,
    body: AddSessionDateBody,
    response: SavedSessionDate,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body: { id: dateId, ...date }, requestId }) => {
      const { organisationId } = principal;
      const wanted = { organisationId, ...params, dateId, values: toDateValues(date) };
      return saved(await addSessionDate(db(), actorOf(principal, requestId), wanted));
    },
  });
}

/** Everyone on the date hears of a new time or place, and that it is canceled. */
function registerChanging(api: Api, db: () => Database): void {
  api.route({
    method: 'put',
    path: DATE,
    access: PLANS,
    params: SessionDateParams,
    body: ChangeSessionDateBody,
    response: SavedSessionDate,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body: { revision, ...date }, requestId }) => {
      const { organisationId } = principal;
      const wanted = { organisationId, ...params, revision, values: toDateValues(date) };
      return saved(await changeSessionDate(db(), actorOf(principal, requestId), wanted));
    },
  });

  api.route({
    method: 'post',
    path: `${DATE}/cancel`,
    access: PLANS,
    params: SessionDateParams,
    response: SavedSessionDate,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, requestId }) => {
      const { organisationId } = principal;
      const of = { organisationId, ...params };
      return saved(await cancelSessionDate(db(), actorOf(principal, requestId), of));
    },
  });
}

const mayOf = (principal: Principal) => ({
  canPlan: allows(PLANS, principal),
  canSeePeople: allows(SEES, principal),
  canMark: allows(MARKS, principal),
});

const LineCursor = z.object({ waits: z.boolean(), at: z.string(), id: z.guid() });

function registerReading(api: Api, db: () => Database, meetings: Meetings): void {
  api.route({
    method: 'get',
    path: PATH,
    access: anyOf(PLANS, SEES),
    params: CourseParams,
    response: CourseSessions,
    errors: ['not_found'],
    handler: async ({ principal, scopes, params: { courseId } }) => {
      const scope = reachOf(principal, scopes);
      const lessons = await courseSessions(db(), { scope, courseId });
      if (!lessons) {
        throw noSuchCourse();
      }
      return {
        lessons: lessons.map(toSessionLesson),
        ...mayOf(principal),
        hasMeetingRoom: await hasMeetingRoom(db(), meetings, principal.organisationId),
      };
    },
  });

  api.route({
    method: 'get',
    path: `${DATE}/people`,
    access: SEES,
    params: SessionDateParams,
    query: PageQuery,
    response: SessionPeople,
    handler: async ({ principal, scope, params, query: { cursor, limit } }) => {
      const after = decodeCursor(LineCursor, cursor);
      const page = await listSessionPeople(db(), { scope, ...params, limit, after });
      const mayMark = allows(MARKS, principal);
      return {
        items: page.items.map((person) => toSessionPerson(person, principal.id, mayMark)),
        nextCursor: encodeCursor(page.next),
      };
    },
  });
}

/** The dates of a course's classroom sessions, who is on them, and who was there. */
export function registerCourseSessions(api: Api, db: () => Database, meetings = NO_MEETINGS): void {
  registerReading(api, db, meetings);
  registerPlanning(api, db);
  registerChanging(api, db);

  /** Present completes the lesson for that person. Another mark takes back what it gave. */
  api.route({
    method: 'post',
    path: `${DATE}/attendance`,
    access: MARKS,
    params: SessionDateParams,
    body: MarkAttendanceBody,
    response: AttendanceMarked,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, scope, params, body, requestId, log }) => {
      const asked = { scope, ...params, ...body };
      const result = await markAttendance(db(), actorOf(principal, requestId), asked);
      if (result.status !== 'saved') {
        throw NOT_MARKED[result.status]();
      }
      await afterLearning(log, result.events, giveNextIn(db()));
      return { marked: result.marked };
    },
  });
}
