import {
  AttemptParams,
  AttemptProgress,
  CourseParams,
  joinStretches,
  MyCourse,
  MyCourseList,
  MyProgress,
  PageQuery,
  ProgressReportBody,
  secondsIn,
  type Stretch,
} from '@open-lms/contracts';
import {
  confirmCompletion,
  findActiveCourse,
  findMyCourse,
  listMyCourses,
  summariseMyCourses,
  reportProgress,
  type AddSeen,
  type AttemptResult,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { NO_AI_PROVIDERS, type AiProviders } from '../modules/ai-provider/settings.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { type LtiContext } from '../lti/context.js';
import { type ScormContent } from '../scorm/launch.js';
import { registerActiveCourse } from './active-course.js';
import { toByHand } from './course-days.js';
import { MyCoursesListKey, noSuchCourse, toAttemptProgress, toMyCourse } from './course-shapes.js';
import { courseTool, progressTool, listMyCoursesTool } from './course-tools.js';
import { registerLaunch } from './learning-launch.js';
import { REFUSED } from './learning-refusals.js';
import { registerMyEntries } from './my-entries.js';
import { registerMyLessonSearch } from './my-lesson-search.js';
import { registerMyNotes } from './my-notes.js';
import { registerMyOutline } from './my-outline.js';
import { registerMyQuestions } from './my-questions.js';
import { registerMySessions } from './my-sessions.js';
import { registerMySummary } from './my-summary.js';
import { registerPageExplanation } from './page-explanation.js';

// Every route here is about the signed-in person: no person id is ever read from the request.
const ACCESS = 'signed-in';

async function progressOf(db: Database, result: AttemptResult, log: Log): Promise<AttemptProgress> {
  if (result.status !== 'ok') {
    throw REFUSED[result.status]();
  }
  await afterLearning(log, result.attempt.events, giveNextIn(db));
  return toAttemptProgress(result.attempt);
}

function registerMyCourses(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/courses',
    access: ACCESS,
    query: PageQuery.extend({ pathDates: z.literal('true').optional() }),
    response: MyCourseList,
    mcp: listMyCoursesTool,
    handler: async ({ principal, query }) => {
      const learner = { organisationId: principal.organisationId, userId: principal.id };
      const after = decodeCursor(MyCoursesListKey, query.cursor);
      const [page, activeCourseId] = await Promise.all([
        listMyCourses(db(), {
          ...learner,
          after,
          limit: query.limit,
          includePathDates: query.pathDates === 'true',
        }),
        after ? undefined : findActiveCourse(db(), learner),
      ]);
      return {
        items: page.items.map(toMyCourse),
        nextCursor: encodeCursor(page.next),
        ...(activeCourseId === undefined ? {} : { activeCourseId }),
      };
    },
  });

  /** One of my courses before I open it. It only reads: nothing starts and nothing completes. */
  api.route({
    method: 'get',
    path: '/me/courses/:courseId',
    access: ACCESS,
    params: CourseParams,
    response: MyCourse,
    mcp: courseTool,
    handler: ({ principal, params }) => readMyCourse(db(), principal, params.courseId),
  });
}

async function readMyCourse(
  db: Database,
  principal: { id: string; organisationId: string },
  courseId: string,
) {
  const result = await findMyCourse(db, {
    organisationId: principal.organisationId,
    userId: principal.id,
    courseId,
  });
  if (result.status !== 'found') {
    throw result.status === 'not_found' ? noSuchCourse() : REFUSED[result.status]();
  }
  return toMyCourse(result.course);
}

function registerMyProgress(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/progress',
    access: ACCESS,
    query: CourseParams.partial(),
    response: MyProgress,
    mcp: progressTool,
    handler: async ({ principal, query }) => {
      if (!query.courseId) {
        return summariseMyCourses(db(), {
          organisationId: principal.organisationId,
          userId: principal.id,
        });
      }
      const mine = await readMyCourse(db(), principal, query.courseId);
      const { course, state, completedAt, attempt, itemCounts } = mine;
      return {
        courseId: course.id,
        state,
        completedAt,
        ...toByHand(mine),
        attempt,
        ...(itemCounts ? { itemCounts } : {}),
      };
    },
  });
}

/** The parts a report tells of, joined to those before by the rule the player goes by too. */
const adding =
  (seen: Stretch[]): AddSeen =>
  (before, lengthSeconds) => {
    const stretches = joinStretches([...before, ...seen], lengthSeconds);
    return { stretches, seconds: secondsIn(stretches) };
  };

function registerAttempt(api: Api, db: () => Database): void {
  /** The video player's heartbeat. The body can claim play time, never progress or completion. */
  api.route({
    method: 'post',
    path: '/me/attempts/:attemptId/progress',
    access: ACCESS,
    params: AttemptParams,
    body: ProgressReportBody,
    response: AttemptProgress,
    handler: async ({ principal, params, body: { seen, ...body }, log }) =>
      progressOf(
        db(),
        await reportProgress(db(), {
          ...body,
          addSeen: seen && adding(seen),
          organisationId: principal.organisationId,
          userId: principal.id,
          attemptId: params.attemptId,
        }),
        log,
      ),
  });

  /** "I have finished this", for a course whose rule is the learner's confirmation. */
  api.route({
    method: 'post',
    path: '/me/attempts/:attemptId/complete',
    access: ACCESS,
    params: AttemptParams,
    response: AttemptProgress,
    handler: async ({ principal, params, log }) =>
      progressOf(
        db(),
        await confirmCompletion(db(), {
          organisationId: principal.organisationId,
          userId: principal.id,
          attemptId: params.attemptId,
        }),
        log,
      ),
  });
}

export function registerLearningRoutes(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
  scorm?: ScormContent,
  ai: AiProviders = NO_AI_PROVIDERS,
): void {
  registerMyCourses(api, db);
  registerActiveCourse(api, db);
  registerMyProgress(api, db);
  registerMySummary(api, db);
  registerMyOutline(api, db);
  registerMyLessonSearch(api, db);
  registerMyNotes(api, db);
  registerLaunch(api, db, lti, scorm, ai);
  registerPageExplanation(api, db, ai);
  registerAttempt(api, db);
  registerMySessions(api, db);
  registerMyQuestions(api, db);
  registerMyEntries(api, db);
}
