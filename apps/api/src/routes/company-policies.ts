import {
  COMPANY_POLICY_LIMITS,
  CompanyPolicies,
  CompanyPolicy,
  CompanyPolicyChangesBody,
  CompanyPolicyParams,
  CompanyPolicySeen,
  NewCompanyPolicyBody,
  PolicyPeople,
  PolicyPeopleQuery,
  SAY_ACCEPT_AGAIN,
  StopPolicyBody,
} from '@open-lms/contracts';
import {
  changeCompanyPolicy,
  countPolicyPeople,
  createCompanyPolicy,
  deleteCompanyPolicyDraft,
  findCompanyPolicy,
  listCompanyPolicies,
  listPolicyPeople,
  stopCompanyPolicy,
  type CompanyPolicyOutcome,
  type CompanyPolicyRefusal,
  type CompanyPolicyRow,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { policyPeopleCsv } from '../company-policies/people-csv.js';
import { withWords } from '../company-policies/words.js';
import { ApiError } from '../errors.js';
import { encodeMemberCursor, memberPositionOf } from '../groups/cursor.js';
import { CSV_TYPE, sendCsv } from '../http/csv.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const POLICIES = '/company-policies';
const POLICY = '/company-policies/:id';
// Whoever may change the company's settings.
const access = 'platform.manage';
const rules = peoplePolicy(access);
const limit = COMPANY_POLICY_LIMITS.policies;

const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);
const SAY = 'Say whether people have to accept this version again';

const REFUSALS: Record<CompanyPolicyRefusal, () => ApiError> = {
  not_allowed: () => new ApiError('forbidden', 'You are not allowed to do this'),
  not_found: () => new ApiError('not_found', 'There is no such policy'),
  too_many: conflict(`You can have up to ${limit} policies`, 'limit'),
  made_otherwise: conflict('This policy was made already, but not like this', 'body.key'),
  changed: conflict('Someone else changed this policy, so nothing was saved', 'body.revision'),
  published: conflict('A policy that was published cannot be deleted', 'version'),
  draft: conflict('Only a policy that was published can be stopped', 'version'),
  stopped: conflict('This policy is no longer used, so it cannot be changed', 'stoppedAt'),
  say_accept_again: () =>
    new ApiError('validation_failed', 'Some of the input is not valid', [
      { path: SAY_ACCEPT_AGAIN, message: SAY },
    ]),
  busy: conflict('Someone else is changing the policies right now. Try again.'),
};
export const noSuchPolicy = REFUSALS.not_found;

const toPolicy = ({ publishedAt, stoppedAt, ...policy }: CompanyPolicyRow): CompanyPolicy => ({
  ...withWords(policy),
  publishedAt: publishedAt?.toISOString() ?? null,
  stoppedAt: stoppedAt?.toISOString() ?? null,
});

function policyOr(outcome: CompanyPolicyOutcome): CompanyPolicy {
  if (!outcome.ok) {
    throw REFUSALS[outcome.refused]();
  }
  return toPolicy(outcome.policy);
}

function registerPolicies(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: POLICIES,
    access,
    response: CompanyPolicies,
    handler: async ({ principal }) => ({
      items: (await listCompanyPolicies(db(), principal.organisationId)).map(toPolicy),
    }),
  });

  api.route({
    method: 'post',
    path: POLICIES,
    access,
    body: NewCompanyPolicyBody,
    response: CompanyPolicy,
    status: 201,
    handler: async ({ principal, requestId, body }) =>
      policyOr(
        await createCompanyPolicy(db(), actorOf(principal, requestId), rules, { ...body, limit }),
      ),
  });
}

function registerPolicy(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: POLICY,
    access,
    params: CompanyPolicyParams,
    response: CompanyPolicy,
    handler: async ({ principal, params }) => {
      const policy = await findCompanyPolicy(db(), principal.organisationId, params.id);
      return policyOr(policy ? { ok: true, policy } : { ok: false, refused: 'not_found' });
    },
  });

  api.route({
    method: 'put',
    path: POLICY,
    access,
    params: CompanyPolicyParams,
    body: CompanyPolicyChangesBody,
    response: CompanyPolicy,
    handler: async ({ principal, requestId, params, body }) => {
      const actor = actorOf(principal, requestId);
      return policyOr(await changeCompanyPolicy(db(), actor, rules, { ...body, id: params.id }));
    },
  });
}

/** Only a draft. What people were asked to accept stays. */
function registerDeleting(api: Api, db: () => Database): void {
  api.route({
    method: 'delete',
    path: POLICY,
    access,
    params: CompanyPolicyParams,
    query: CompanyPolicySeen,
    response: z.null(),
    status: 204,
    handler: async ({ principal, requestId, params, query: { revision } }) => {
      const actor = actorOf(principal, requestId);
      const seen = { id: params.id, revision };
      const outcome = await deleteCompanyPolicyDraft(db(), actor, rules, seen);
      if (!outcome.ok) {
        throw REFUSALS[outcome.refused]();
      }
      return null;
    },
  });
}

/** Nobody is asked any more. Who accepted it stays. */
function registerStopping(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/company-policies/:id/stop',
    access,
    params: CompanyPolicyParams,
    body: StopPolicyBody,
    response: CompanyPolicy,
    handler: async ({ principal, requestId, params, body: { revision } }) => {
      const seen = { id: params.id, revision };
      return policyOr(await stopCompanyPolicy(db(), actorOf(principal, requestId), rules, seen));
    },
  });
}

function registerPeople(api: Api, db: () => Database): void {
  /** Who accepted it, and who did not yet. */
  api.route({
    method: 'get',
    path: '/company-policies/:id/people',
    access,
    params: CompanyPolicyParams,
    query: PolicyPeopleQuery,
    response: PolicyPeople,
    handler: async ({ principal: { organisationId }, params, query }) => {
      const of = { organisationId, policyId: params.id };
      if (!(await findCompanyPolicy(db(), organisationId, params.id))) {
        throw noSuchPolicy();
      }
      const accepted = query.accepted && query.accepted === 'yes';
      const after = await memberPositionOf(db(), organisationId, query.cursor);
      const [{ people, next }, total] = await Promise.all([
        listPolicyPeople(db(), of, { accepted, limit: query.limit, after }),
        countPolicyPeople(db(), of, accepted),
      ]);
      return {
        items: people.map(({ acceptedAt, hasLeft: _hasLeft, ...person }) => ({
          ...person,
          acceptedAt: acceptedAt?.toISOString() ?? null,
        })),
        nextCursor: encodeMemberCursor(next),
        total,
      };
    },
  });
}

function registerPeopleFile(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/company-policies/:id/people/export',
    access,
    params: CompanyPolicyParams,
    response: z.string(),
    sends: [CSV_TYPE],
    statuses: [200],
    send: (csv, _req, res) => Promise.resolve(sendCsv(res, 'policy-people.csv', csv)),
    cacheControl: 'no-store',
    handler: ({ principal, requestId, params }) =>
      policyPeopleCsv(db(), actorOf(principal, requestId), params.id),
  });
}

/** What a company asks its people to read and accept, for those who may change its settings. */
export function registerCompanyPolicyRoutes(api: Api, db: () => Database): void {
  registerPolicies(api, db);
  registerPolicy(api, db);
  registerDeleting(api, db);
  registerStopping(api, db);
  registerPeople(api, db);
  registerPeopleFile(api, db);
}
