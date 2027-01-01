import {
  LessonMarkParams,
  LessonStanding,
  MarkLessonBody,
  UndoLessonBody,
} from '@open-lms/contracts';
import {
  markLesson,
  unmarkLesson,
  type Database,
  type LessonStanding as Standing,
  type MarkLessonResult,
  type UnmarkLessonResult,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { isoOrNull } from './course-shapes.js';

const ACCESS = 'enrolments.manage';
const PATH = '/courses/:courseId/enrolments/:userId/lessons/:itemId/completion';

const notEnrolled = (): ApiError =>
  new ApiError('not_found', 'This person is not enrolled in this course');

const markChanged = (): ApiError =>
  new ApiError(
    'conflict',
    'The completion by hand of this lesson was changed meanwhile. Look at it again.',
  );

const noLesson = (): ApiError =>
  new ApiError('not_found', 'There is no such lesson in this course');

const NOT_MARKED: Record<Exclude<MarkLessonResult['status'], 'marked'>, () => ApiError> = {
  not_enrolled: notEnrolled,
  lesson_not_found: noLesson,
  mark_changed: markChanged,
  completed: () =>
    new ApiError(
      'conflict',
      'This person has completed the lesson themselves. Nothing was changed',
    ),
};

const NOT_TAKEN_BACK: Record<
  Exclude<UnmarkLessonResult['status'], 'taken_back'>,
  () => ApiError
> = { not_enrolled: notEnrolled, lesson_not_found: noLesson, mark_changed: markChanged };

const toStanding = ({ lessonCompleted, courseCompletedAt }: Standing) => ({
  completed: lessonCompleted,
  courseCompletedAt: isoOrNull(courseCompletedAt),
});

const registerMarking = (api: Api, db: () => Database): void =>
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    params: LessonMarkParams,
    body: MarkLessonBody,
    response: LessonStanding,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId, log }) => {
      const result = await markLesson(db(), actorOf(principal, requestId), { ...params, ...body });
      if (result.status !== 'marked') {
        throw NOT_MARKED[result.status]();
      }
      if (result.changed) {
        const { courseId, itemId, userId: personId } = params;
        const msg = 'lesson marked as completed by hand';
        log({ level: 'info', msg, courseId, itemId, personId, nextCoursesGiven: result.given });
      }
      return toStanding(result);
    },
  });

/** Only a mark made by hand. The lesson is then completed if the person did so themselves. */
const registerUndoing = (api: Api, db: () => Database): void =>
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    params: LessonMarkParams,
    body: UndoLessonBody,
    response: LessonStanding,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId, log }) => {
      const seen = { ...params, ...body };
      const result = await unmarkLesson(db(), actorOf(principal, requestId), seen);
      if (result.status !== 'taken_back') {
        throw NOT_TAKEN_BACK[result.status]();
      }
      if (result.changed) {
        const { courseId, itemId, userId: personId } = params;
        log({ level: 'info', msg: 'lesson by hand undone', courseId, itemId, personId });
      }
      return toStanding(result);
    },
  });

/** Whoever may mark a course as completed for a person may do so for one of its lessons. */
export function registerLessonMark(api: Api, db: () => Database): void {
  registerMarking(api, db);
  registerUndoing(api, db);
}
