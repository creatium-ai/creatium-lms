import {
  CourseHandIns,
  CourseParams,
  HandInFileParams,
  HandInForReview,
  HandInParams,
  HandInsQuery,
  ReviewHandInBody,
} from '@open-lms/contracts';
import {
  countAssignments,
  type Database,
  findHandIn,
  type HandInToReview,
  listHandIns,
  readHandInFile,
  reviewHandIn,
  type ReviewResult,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { allows, changesOverUnits, overUnits, type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { actorOf } from '../people/answer.js';
import { EnrolmentListKey, noSuchCourse } from './course-shapes.js';
import { handInFile, sendingFile } from './hand-in-file.js';
import { roundOf, toHandIn, toHandInLearner, toHandInListRow } from './hand-in-shapes.js';

// Whoever may read how a person is doing reads what they handed in, and nobody else. They answer
// it too, unless they only audit or it is their own.
const ACCESS = overUnits('progress.read');
const MAY_ANSWER = changesOverUnits('progress.read');
const PATH = '/progress/courses/:courseId/hand-ins';

const NOT_REVIEWED: Record<Exclude<ReviewResult['status'], 'saved'>, () => ApiError> = {
  not_found: () => new ApiError('not_found', 'There is no such hand-in'),
  not_published: () => new ApiError('course_not_published', 'Publish the course to answer this'),
  own: () => new ApiError('forbidden', 'You cannot review your own work'),
  reviewed: () =>
    new ApiError('conflict', 'Someone else changed this hand-in, so nothing was saved'),
};

const toForReview = (
  { learner, lesson, instructions, versions, ...round }: HandInToReview,
  mayAnswer: boolean,
) => ({
  learner: toHandInLearner(learner),
  lesson: { ...lesson, instructions },
  versions: versions.map(toHandIn),
  ...roundOf(round),
  canReview: mayAnswer && versions[0].decision === null,
});

function registerReading(api: Api, db: () => Database): void {
  /** The newest work of each learner for each assignment of the course. */
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    query: HandInsQuery,
    response: CourseHandIns,
    errors: ['not_found'],
    handler: async ({ scope, params: { courseId }, query: { cursor, ...query } }) => {
      const after = decodeCursor(EnrolmentListKey, cursor);
      const assignments = await countAssignments(db(), { scope, courseId });
      if (assignments === undefined) {
        throw noSuchCourse();
      }
      const page = await listHandIns(db(), { scope, courseId, ...query, after });
      const items = page.items.map(toHandInListRow);
      return { items, nextCursor: encodeCursor(page.next), assignments };
    },
  });

  api.route({
    method: 'get',
    path: `${PATH}/:handInId`,
    access: ACCESS,
    params: HandInParams,
    response: HandInForReview,
    errors: ['not_found'],
    handler: async ({ principal, scope, params }) => {
      const found = await findHandIn(db(), { scope, ...params });
      if (!found) {
        throw NOT_REVIEWED.not_found();
      }
      const isOwn = found.learner.id === principal.id;
      return toForReview(found, !isOwn && allows(MAY_ANSWER, principal));
    },
  });
}

function registerHandInFile(api: Api, db: () => Database): void {
  /** A file of one version. Who may see that work is asked right before it is read. */
  api.route({
    ...sendingFile,
    path: `${PATH}/:handInId/files/:fileId`,
    access: ACCESS,
    params: HandInFileParams,
    handler: async ({ scope, params }) => {
      const file = await readHandInFile(db(), { scope, ...params });
      return handInFile(file);
    },
  });
}

/** The hand-ins of a course, for people who read the progress of who handed them in. */
export function registerHandIns(api: Api, db: () => Database): void {
  registerReading(api, db);
  registerHandInFile(api, db);

  /** Answers the newest version, once. Accepting completes the lesson for that learner. */
  api.route({
    method: 'post',
    path: `${PATH}/:handInId/review`,
    access: MAY_ANSWER,
    params: HandInParams,
    body: ReviewHandInBody,
    response: HandInForReview,
    errors: ['not_found', 'course_not_published', 'conflict'],
    handler: async ({ principal, scope, params, body, requestId, log }) => {
      const asked = { scope, ...params, ...body };
      const result = await reviewHandIn(db(), actorOf(principal, requestId), asked);
      if (result.status !== 'saved') {
        throw NOT_REVIEWED[result.status]();
      }
      await afterLearning(log, result.events, giveNextIn(db()));
      return toForReview(result.found, true);
    },
  });
}
