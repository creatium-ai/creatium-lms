import {
  CourseParams,
  MAX_TERMS_A_DAY,
  MAX_WAITING_TERMS,
  MyGlossary,
  NewTermBody,
} from '@open-lms/contracts';
import { type Database, readMyGlossary, suggestTerm, type Suggested } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { noSuchCourse } from './course-shapes.js';

const TOO_MANY = 'too_many_requests';
const PATH = '/me/courses/:courseId/glossary';

export const knownTerm = () =>
  new ApiError('conflict', 'This term is there already', [
    { path: 'body.term', message: 'Already in the glossary, or waiting for its author' },
  ]);

const NOT_TAKEN: Record<Exclude<Suggested, 'saved'>, () => ApiError> = {
  not_found: noSuchCourse,
  closed: () =>
    new ApiError('conflict', 'This course takes no suggestions now', [
      { path: 'suggestions', message: 'Turned off by its author' },
    ]),
  known: knownTerm,
  waiting: () =>
    new ApiError(TOO_MANY, `You can have ${MAX_WAITING_TERMS} suggestions waiting in a course`, [
      { path: 'waiting', message: 'Wait until an author has looked at them' },
    ]),
  today: () =>
    new ApiError(
      TOO_MANY,
      `You can send up to ${MAX_TERMS_A_DAY} suggestions to a course in 24 hours`,
    ),
  taken: () => new ApiError('conflict', 'The id of this term is in use'),
};

const keyOf = ({ organisationId, id: userId }: Principal, { courseId }: CourseParams) => ({
  organisationId,
  userId,
  courseId,
});

async function mine(db: Database, key: ReturnType<typeof keyOf>): Promise<MyGlossary> {
  const glossary = await readMyGlossary(db, key);
  if (!glossary) {
    throw noSuchCourse();
  }
  return glossary;
}

/** The glossary of a course for a learner, for as long as they have the course. Nobody is named. */
export function registerMyGlossaryRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    params: CourseParams,
    response: MyGlossary,
    errors: ['not_found'],
    handler: ({ principal, params }) => mine(db(), keyOf(principal, params)),
  });

  /** Suggests a term, and answers the glossary with it among the person's own. */
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    params: CourseParams,
    body: NewTermBody,
    response: MyGlossary,
    errors: ['not_found', 'conflict', TOO_MANY],
    handler: async ({ principal, params, body }) => {
      const key = keyOf(principal, params);
      const suggested = await suggestTerm(db(), key, body);
      if (suggested !== 'saved') {
        throw NOT_TAKEN[suggested]();
      }
      return mine(db(), key);
    },
  });
}
