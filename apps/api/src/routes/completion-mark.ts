import {
  Enrolment,
  EnrolmentParams,
  MarkCompleteBody,
  UndoCompletionBody,
} from '@open-lms/contracts';
import {
  markComplete,
  takeBackMark,
  type Database,
  type MarkResult,
  type TakeBackResult,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { toEnrolment } from './enrolment-dates.js';
import { registerLessonMark } from './lesson-mark.js';

const ACCESS = 'enrolments.manage';
const PATH = '/courses/:courseId/enrolments/:userId/completion';

const notEnrolled = (): ApiError =>
  new ApiError('not_found', 'This person is not enrolled in this course');

const dayToCome = (): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    { path: 'body.day', message: 'The day cannot be later than today' },
  ]);

const markChanged = (): ApiError =>
  new ApiError(
    'conflict',
    'The completion by hand of this course was changed meanwhile. Look at it again.',
    [{ path: 'body.was', message: 'This is not how the course is marked any more' }],
  );

const NOT_MARKED: Record<Exclude<MarkResult['status'], 'marked'>, () => ApiError> = {
  not_enrolled: notEnrolled,
  day_to_come: dayToCome,
  mark_changed: markChanged,
  completed: () =>
    new ApiError(
      'conflict',
      'This person has completed the course themselves. Nothing was changed',
    ),
};

const NOT_TAKEN_BACK: Record<Exclude<TakeBackResult['status'], 'taken_back'>, () => ApiError> = {
  not_enrolled: notEnrolled,
  mark_changed: markChanged,
  not_marked: () => new ApiError('conflict', 'Nobody marked this course as completed by hand'),
};

/** Asking again puts the new day and reason in place of the old ones. */
const registerMarking = (api: Api, db: () => Database): void =>
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    params: EnrolmentParams,
    body: MarkCompleteBody,
    response: Enrolment,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId, log }) => {
      const mark = { ...params, ...body };
      const result = await markComplete(db(), actorOf(principal, requestId), mark);
      if (result.status !== 'marked') {
        throw NOT_MARKED[result.status]();
      }
      if (result.changed) {
        const { courseId, userId: personId } = params;
        const { given } = result;
        const msg = 'course marked as completed by hand';
        log({ level: 'info', msg, courseId, personId, nextCoursesGiven: given });
      }
      return toEnrolment(result.enrolment);
    },
  });

/** Only a mark made by hand. The course is then completed if the person did so themselves. */
const registerUndoing = (api: Api, db: () => Database): void =>
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    params: EnrolmentParams,
    body: UndoCompletionBody,
    response: Enrolment,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId, log }) => {
      const seen = { ...params, ...body };
      const result = await takeBackMark(db(), actorOf(principal, requestId), seen);
      if (result.status !== 'taken_back') {
        throw NOT_TAKEN_BACK[result.status]();
      }
      if (result.changed) {
        const { courseId, userId: personId } = params;
        log({ level: 'info', msg: 'completion by hand undone', courseId, personId });
      }
      return toEnrolment(result.enrolment);
    },
  });

/** Whoever may enroll people says that one of them has completed a course, with a day and why. */
export function registerCompletionMark(api: Api, db: () => Database): void {
  registerMarking(api, db);
  registerUndoing(api, db);
  registerLessonMark(api, db);
}
