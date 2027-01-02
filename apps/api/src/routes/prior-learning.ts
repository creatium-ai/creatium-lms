import {
  AddedPriorLearning,
  MyPriorLearning,
  NewPriorLearning,
  PersonParams,
  PersonPriorLearning,
  PersonPriorLearningParams,
  PRIOR_LEARNING_LIMITS as LIMITS,
  PriorLearningParams,
  PriorLearningReview,
} from '@open-lms/contracts';
import {
  addPriorLearning,
  type Database,
  listPriorLearning,
  listPriorLearningOf,
  type PriorLearningRow,
  type PriorReviewResult,
  removePriorLearning,
  reviewPriorLearning,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { scopeOf } from '../http/access.js';
import { changesOverUnits, overUnits, type Api } from '../http/route.js';
import { actorOf, NO_SUCH_PERSON } from '../people/answer.js';
import {
  alreadyReviewed,
  noSuchCertificate,
  registerPriorLearningFiles,
} from './prior-learning-files.js';

const ACCESS = overUnits('progress.read');
const REVIEW = changesOverUnits('progress.read');
const MINE = '/me/prior-learning';
const THEIRS = '/progress/people/:id/prior-learning';

const REFUSED: Record<Exclude<PriorReviewResult, 'saved'>, () => ApiError> = {
  not_found: noSuchCertificate,
  own: () => new ApiError('forbidden', 'You cannot review your own certificates'),
  changed: () => changedMeanwhile('this certificate', ['body.revision']),
  no_proof: () =>
    new ApiError('conflict', 'There is no link or file to accept', [
      { path: 'body.decision', message: 'Wait for a link or a file, or decline it' },
    ]),
};

const toItem = ({ createdAt, reviewedAt, ...row }: PriorLearningRow) => ({
  ...row,
  addedAt: createdAt.toISOString(),
  reviewedAt: reviewedAt?.toISOString() ?? null,
});

const listMine = async (db: Database, { organisationId, id: userId }: Principal) => ({
  items: (await listPriorLearning(db, { organisationId, userId }, LIMITS.items)).map(toItem),
});

/** What the caller learned elsewhere. Each change answers with the whole list as it is then. */
function registerMine(api: Api, db: () => Database): void {
  const answers = { access: 'signed-in', response: MyPriorLearning } as const;
  api.route({
    ...answers,
    method: 'get',
    path: MINE,
    handler: ({ principal }) => listMine(db(), principal),
  });
  api.route({
    ...answers,
    method: 'post',
    path: MINE,
    body: NewPriorLearning,
    response: AddedPriorLearning,
    status: 201,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body }) => {
      const added = await addPriorLearning(db(), actorOf(principal, requestId), body, LIMITS.items);
      if (added === undefined) {
        throw new ApiError('conflict', `You can add up to ${LIMITS.items} certificates`);
      }
      return { ...(await listMine(db(), principal)), added };
    },
  });
  api.route({
    ...answers,
    method: 'delete',
    path: `${MINE}/:priorLearningId`,
    params: PriorLearningParams,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params }) => {
      const actor = actorOf(principal, requestId);
      const result = await removePriorLearning(db(), actor, params.priorLearningId);
      if (result !== 'saved') {
        throw result === 'reviewed' ? alreadyReviewed() : noSuchCertificate();
      }
      return listMine(db(), principal);
    },
  });
}

/**
 * Certificates from elsewhere, for a reviewer to accept or decline. They are shown apart from what
 * was learned here: a decision completes no course and changes no skill level.
 */
export function registerPriorLearningRoutes(api: Api, db: () => Database): void {
  registerMine(api, db);
  registerPriorLearningFiles(api, db);
  api.route({
    method: 'get',
    path: THEIRS,
    access: ACCESS,
    params: PersonParams,
    response: PersonPriorLearning,
    errors: ['not_found'],
    handler: async ({ principal, scope, params: { id } }) => {
      // An auditor reads about everybody, and can still review the people of one team.
      const changes = principal.id === id ? undefined : scopeOf(principal, REVIEW);
      const found = await listPriorLearningOf(db(), scope, id, LIMITS.items, changes);
      if (!found) {
        throw new ApiError('not_found', NO_SUCH_PERSON);
      }
      return { ...found, items: found.items.map(toItem) };
    },
  });
  api.route({
    method: 'post',
    path: `${THEIRS}/:priorLearningId/review`,
    access: REVIEW,
    params: PersonPriorLearningParams,
    body: PriorLearningReview,
    response: MyPriorLearning,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, scope, requestId, params, body }) => {
      const { id: userId, priorLearningId: id } = params;
      const asked = { scope, userId, id, ...body };
      const result = await reviewPriorLearning(db(), actorOf(principal, requestId), asked);
      if (result !== 'saved') {
        throw REFUSED[result]();
      }
      const { organisationId } = principal;
      const rows = await listPriorLearning(db(), { organisationId, userId }, LIMITS.items);
      return { items: rows.map(toItem) };
    },
  });
}
