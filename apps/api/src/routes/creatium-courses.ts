import { CreatiumCourse, CreatiumCourseBody, CreatiumRemixBody } from '@open-lms/contracts';
import {
  creatiumLessonOf,
  MOST_CREATIUM_COURSES_AT_ONCE,
  startCreatiumCourse,
  type Database,
  type NewCreatiumCourse,
  type PeopleActor,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { creatiumRequest, remixRequest, sendCourse } from '../modules/creatium/courses.js';
import { type Creatium } from '../modules/creatium/settings.js';
import { actorOf } from '../people/answer.js';
import { contentOff } from '../scorm/off.js';
import {
  connected,
  messageOf,
  registerCreatiumCost,
  registerCreatiumReads,
  toCourse,
} from './creatium-reads.js';
import { CREATE, REMIX } from './creatium-words.js';

type GetDb = () => Database;

const tooMany = () =>
  new ApiError(
    'too_many_requests',
    `Creatium is already making ${MOST_CREATIUM_COURSES_AT_ONCE} courses for this organization. Ask again when one is ready.`,
  );

interface Asking {
  db: Database;
  creatium: Creatium;
  /** This install can keep and play the packages that Creatium makes. */
  playable: boolean;
  actor: PeopleActor;
  log: Log;
}

/** Nothing is recorded, and Creatium hears nothing, unless the course could be brought in too. */
async function requireReady({ db, creatium, playable, actor }: Asking): Promise<void> {
  if (!playable) {
    throw contentOff('Creatium');
  }
  await connected(db, creatium, actor.organisationId);
}

async function ask(asking: Asking, wish: NewCreatiumCourse): Promise<CreatiumCourse> {
  const { db, creatium, actor, log } = asking;
  const started = await startCreatiumCourse(db, actor, wish);
  if (started.status === 'too_many') {
    throw tooMany();
  }
  const { course } = started;
  const now = started.status === 'again' ? course : await sendCourse(db, creatium, course, log);
  if (now.status === 'failed') {
    throw new ApiError('conflict', messageOf(now));
  }
  return toCourse(now);
}

const SAME = {
  method: 'post',
  access: 'courses.manage',
  response: CreatiumCourse,
  status: 202,
} as const;

function registerRemix(api: Api, db: GetDb, creatium: Creatium, playable: boolean): void {
  api.route({
    ...SAME,
    path: '/creatium/courses/remix',
    body: CreatiumRemixBody,
    errors: ['conflict', 'not_found', 'too_many_requests', 'content_unavailable'],
    mcp: { name: 'remix_creatium_course', description: REMIX, writes: true, openWorld: true },
    handler: async ({ principal, requestId, body, log }) => {
      const actor = actorOf(principal, requestId);
      const asking = { db: db(), creatium, playable, actor, log };
      const fromLessonId = await creatiumLessonOf(db(), actor.organisationId, body.courseId);
      if (fromLessonId === undefined) {
        throw new ApiError('not_found', 'Only a course that Creatium made here can be remixed.');
      }
      await requireReady(asking);
      const { title, description } = body;
      const request = remixRequest(body);
      return ask(asking, { title, description: description || null, fromLessonId, request });
    },
  });
}

/** `playable`: this install can keep and play the packages that Creatium makes. */
export function registerCreatiumCourseRoutes(
  api: Api,
  db: GetDb,
  creatium: Creatium,
  playable: boolean,
): void {
  registerCreatiumReads(api, db, creatium);
  registerCreatiumCost(api, db, creatium);
  api.route({
    ...SAME,
    path: '/creatium/courses',
    body: CreatiumCourseBody,
    errors: ['conflict', 'too_many_requests', 'content_unavailable'],
    mcp: { name: 'create_creatium_course', description: CREATE, writes: true, openWorld: true },
    handler: async ({ principal, requestId, body, log }) => {
      const asking = { db: db(), creatium, playable, actor: actorOf(principal, requestId), log };
      await requireReady(asking);
      const { title, description } = body;
      return ask(asking, {
        title,
        description: description || null,
        request: creatiumRequest(body),
      });
    },
  });
  registerRemix(api, db, creatium, playable);
}
