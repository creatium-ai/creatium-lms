import {
  CreatiumCourse,
  CreatiumCourseBody,
  CreatiumCourseList,
  CreatiumOptions,
  type CreatiumCourseProblem,
} from '@open-lms/contracts';
import {
  listCreatiumCourses,
  MOST_CREATIUM_COURSES_AT_ONCE,
  startCreatiumCourse,
  type CreatiumCourseRow,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { CreatiumError, readCreatium, type CreatiumCall } from '../modules/creatium/call.js';
import { creatiumCall, creatiumRequest, sendCourse } from '../modules/creatium/courses.js';
import { type Creatium } from '../modules/creatium/settings.js';
import { actorOf } from '../people/answer.js';
import { contentOff } from '../scorm/off.js';
import { iso } from './course-shapes.js';

const PATH = '/creatium/courses';
const ACCESS = 'courses.manage';
const OPTIONS_MS = 15_000;
type GetDb = () => Database;

const words = (text: string): string => text.trim().replaceAll(/\s*\n\s*/g, ' ');

const CREATE = words(`
  Makes a complete course with Creatium: slides, narration and a video. It spends the organization's
  Creatium tokens, so first agree the title, topic, theme and number of slides with the person and
  get a clear yes. Creatium also publishes the lesson at a link that anyone who has it can open, so
  tell them not to include anything confidential. It takes a while: this answers at once, and the
  course then appears in the LMS under Courses as an unpublished draft. You cannot publish or assign
  it; a person checks it and does that. Use list_creatium_courses to see how it is coming along.`);
const OPTIONS = words(`
  The themes and presenters the organization has at Creatium, with their ids. Call it before
  create_creatium_course, and let the person choose by name.`);
const LIST = words(`
  The courses the signed-in person asked Creatium for, newest first: whether each is being made, is
  ready as a draft in the LMS, or failed and why.`);

const FAILED: Record<CreatiumCourseProblem, string> = {
  not_allowed:
    'This was stopped, because you or your assistant could no longer make courses at the time. Look for the lesson in Creatium before asking again.',
  key_missing: 'Creatium is not connected. An admin can connect it in Settings, Creatium.',
  key_refused: 'Creatium refused the saved key. An admin can replace it in Settings, Creatium.',
  no_access: 'The Creatium key may not make lessons. An admin can check it at Creatium.',
  out_of_tokens: 'The organization has too few Creatium tokens for this course.',
  not_accepted:
    'Creatium did not accept the request. Check the theme and presenter, then ask again.',
  not_made: 'Creatium could not finish this course. Look for the lesson in Creatium, or ask again.',
  lost: 'Creatium no longer knows this course. Look for the lesson in Creatium before asking again.',
  package_refused: 'The LMS could not open the finished course. The lesson is still in Creatium.',
  no_room: 'The LMS has no storage left for this course. The lesson is still in Creatium.',
  timed_out: 'This took too long and was stopped. Look for the lesson in Creatium first.',
};
const GOING = {
  making: 'Creatium is making it. It will appear under Courses as a draft.',
  ready:
    'It arrived under Courses as a draft. If nobody has published it yet, a person has to check it and do that.',
};

const DELETED = 'It arrived under Courses, and the course has been deleted since.';

function messageOf({ status, problem, courseId }: CreatiumCourseRow): string {
  if (status === 'failed') {
    return FAILED[problem ?? 'not_made'];
  }
  return status === 'ready' && courseId === null ? DELETED : GOING[status];
}

const toCourse = (row: CreatiumCourseRow): CreatiumCourse => ({
  id: row.id,
  title: row.title,
  status: row.status,
  courseId: row.status === 'ready' ? row.courseId : null,
  message: messageOf(row),
  createdAt: iso(row.createdAt),
});

async function connected(
  db: Database,
  creatium: Creatium,
  organisationId: string,
): Promise<CreatiumCall> {
  const call = await creatiumCall(db, creatium, organisationId, OPTIONS_MS);
  if (!call) {
    throw new ApiError('conflict', FAILED.key_missing);
  }
  return call;
}

// Creatium has more to say about each one, which nobody needs here.
const Choices = z.array(z.object({ id: z.coerce.string(), name: z.string() }));

async function optionsFrom(call: CreatiumCall): Promise<CreatiumOptions> {
  try {
    const [themes, presenters] = await Promise.all([
      readCreatium('/assets/slide-templates', call),
      readCreatium('/assets/lesson-presenters', call),
    ]);
    return {
      themes: z.object({ templates: Choices }).parse(themes).templates,
      presenters: z.object({ presenters: Choices }).parse(presenters).presenters,
    };
  } catch (err) {
    if (err instanceof CreatiumError && err.reason === 'key_refused') {
      throw new ApiError('conflict', FAILED.key_refused);
    }
    if (err instanceof CreatiumError || err instanceof z.ZodError) {
      const message = 'Creatium did not answer. Try again in a few minutes.';
      throw new ApiError('provider_unavailable', message, undefined, { cause: err });
    }
    throw err;
  }
}

function registerReads(api: Api, db: GetDb, creatium: Creatium): void {
  api.route({
    method: 'get',
    path: '/creatium/options',
    access: ACCESS,
    response: CreatiumOptions,
    errors: ['conflict', 'provider_unavailable'],
    mcp: { name: 'get_creatium_options', description: OPTIONS, forWriting: true },
    handler: async ({ principal }) =>
      optionsFrom(await connected(db(), creatium, principal.organisationId)),
  });
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: CreatiumCourseList,
    mcp: { name: 'list_creatium_courses', description: LIST, forWriting: true },
    handler: async ({ principal: { organisationId, id } }) => ({
      items: (await listCreatiumCourses(db(), organisationId, id)).map(toCourse),
    }),
  });
}

const tooMany = () =>
  new ApiError(
    'too_many_requests',
    `Creatium is already making ${MOST_CREATIUM_COURSES_AT_ONCE} courses for this organization. Ask again when one is ready.`,
  );

/** `playable`: this install can keep and play the packages that Creatium makes. */
export function registerCreatiumCourseRoutes(
  api: Api,
  db: GetDb,
  creatium: Creatium,
  playable: boolean,
): void {
  registerReads(api, db, creatium);
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    body: CreatiumCourseBody,
    response: CreatiumCourse,
    status: 202,
    errors: ['conflict', 'too_many_requests', 'content_unavailable'],
    mcp: { name: 'create_creatium_course', description: CREATE, writes: true, openWorld: true },
    handler: async ({ principal, requestId, body, log }) => {
      if (!playable) {
        throw contentOff('Creatium');
      }
      await connected(db(), creatium, principal.organisationId);
      const { title, description } = body;
      const started = await startCreatiumCourse(db(), actorOf(principal, requestId), {
        title,
        description: description || null,
        request: creatiumRequest(body),
      });
      if (started.status === 'too_many') {
        throw tooMany();
      }
      const { course } = started;
      const now =
        started.status === 'again' ? course : await sendCourse(db(), creatium, course, log);
      if (now.status === 'failed') {
        throw new ApiError('conflict', messageOf(now));
      }
      return toCourse(now);
    },
  });
}
