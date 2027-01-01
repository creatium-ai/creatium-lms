import {
  CourseGlossary,
  CourseParams,
  GlossarySettings,
  GlossaryTerm,
  MAX_GLOSSARY_TERMS,
  NewTermBody,
  SaveTermBody,
  TermParams,
} from '@open-lms/contracts';
import {
  addTerm,
  type Database,
  declineTerm,
  deleteTerm,
  letSuggest,
  readGlossary,
  saveTerm,
  type TermEdited,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { noSuchCourse } from './course-shapes.js';
import { knownTerm } from './my-glossary.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/glossary';
const TERMS = `${PATH}/terms`;
const ONE = `${TERMS}/:termId`;
const WHAT = 'this term';
const policy = peoplePolicy(ACCESS);
type UseDb = () => Database;

const noSuchTerm = () => new ApiError('not_found', 'There is no such term in this course');

const REFUSED = {
  not_allowed: () => refusalOf('not_allowed'),
  not_found: noSuchTerm,
  known: knownTerm,
  full: () =>
    new ApiError('conflict', `A glossary holds up to ${MAX_GLOSSARY_TERMS} terms`, [
      { path: 'body', message: 'The glossary is full' },
    ]),
  taken: () =>
    new ApiError('conflict', 'This term was added before with other words, or its id is in use', [
      { path: 'body.id', message: 'Already used' },
    ]),
} as const;

function savedOr(result: TermEdited, missing: () => ApiError = noSuchTerm): GlossaryTerm {
  if (result.status === 'saved') {
    return result.term;
  }
  if (result.status === 'changed_meanwhile') {
    throw changedMeanwhile(WHAT, result.fields);
  }
  throw result.status === 'not_found' ? missing() : REFUSED[result.status]();
}

function registerWhole(api: Api, db: UseDb): void {
  /** What the course explains, and what waits for an author: the oldest first. */
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    response: CourseGlossary,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params }) => {
      const glossary = await readGlossary(db(), { organisationId, ...params });
      if (!glossary) {
        throw noSuchCourse();
      }
      return glossary;
    },
  });

  /** Whether people in the course can suggest terms. */
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    params: CourseParams,
    body: GlossarySettings,
    response: GlossarySettings,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      const { status } = await letSuggest(db(), actor, policy, { ...params, ...body });
      if (status !== 'saved') {
        throw status === 'not_found' ? noSuchCourse() : refusalOf(status);
      }
      return body;
    },
  });
}

function registerWords(api: Api, db: UseDb): void {
  api.route({
    method: 'post',
    path: TERMS,
    access: ACCESS,
    params: CourseParams,
    body: NewTermBody,
    response: GlossaryTerm,
    status: 201,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      return savedOr(await addTerm(db(), actor, policy, { ...params, ...body }), noSuchCourse);
    },
  });

  /** Saves the words of a term. For a suggestion this is what accepts it, as it is or edited. */
  api.route({
    method: 'put',
    path: ONE,
    access: ACCESS,
    params: TermParams,
    body: SaveTermBody,
    response: GlossaryTerm,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { courseId, termId: id }, body }) => {
      const actor = actorOf(principal, requestId);
      return savedOr(await saveTerm(db(), actor, policy, { courseId, id, ...body }));
    },
  });
}

function registerRemovals(api: Api, db: UseDb): void {
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: TermParams,
    response: z.undefined(),
    status: 204,
    errors: ['not_found'],
    handler: async ({ principal, requestId, params: { courseId, termId: id } }) => {
      const actor = actorOf(principal, requestId);
      const { status } = await deleteTerm(db(), actor, policy, { courseId, id });
      if (status !== 'deleted') {
        throw REFUSED[status]();
      }
      return undefined;
    },
  });

  /** Turns a suggestion away. Not for a term that was accepted meanwhile. */
  api.route({
    method: 'post',
    path: `${ONE}/decline`,
    access: ACCESS,
    params: TermParams,
    response: z.undefined(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { courseId, termId: id } }) => {
      const actor = actorOf(principal, requestId);
      const { status } = await declineTerm(db(), actor, policy, { courseId, id });
      if (status === 'changed_meanwhile') {
        throw changedMeanwhile(WHAT, ['waiting']);
      }
      if (status !== 'declined') {
        throw REFUSED[status]();
      }
      return undefined;
    },
  });
}

/** The glossary of a course, for those who may change the course. */
export function registerCourseGlossaryRoutes(api: Api, db: UseDb): void {
  registerWhole(api, db);
  registerWords(api, db);
  registerRemovals(api, db);
}
