import { CreatiumCourse, CreatiumCourseBody } from '@open-lms/contracts';
import { MOST_CREATIUM_COURSES_AT_ONCE, startCreatiumCourse, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { creatiumRequest, sendCourse } from '../modules/creatium/courses.js';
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
import { CREATE } from './creatium-words.js';

const PATH = '/creatium/courses';
const ACCESS = 'courses.manage';
type GetDb = () => Database;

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
  registerCreatiumReads(api, db, creatium);
  registerCreatiumCost(api, db, creatium);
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
      const wish = { title, description: description || null, request: creatiumRequest(body) };
      const started = await startCreatiumCourse(db(), actorOf(principal, requestId), wish);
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
