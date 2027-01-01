import {
  AcceptPolicyBody,
  CompanyPolicyParams,
  CompanyPolicyText,
  MyCompanyPolicies,
  MyCompanyPoliciesQuery,
  OpenCompanyPolicy,
} from '@open-lms/contracts';
import {
  acceptCompanyPolicy,
  listMyPolicies,
  openCompanyPolicy,
  readMyPolicy,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { noSuchPolicy } from '../company-policies/refusals.js';
import { withWords } from '../company-policies/words.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';

const access = 'signed-in';
const CHANGED = 'This policy has changed. Read the new version';

const readerOf = ({ id: userId, organisationId }: Principal) => ({ organisationId, userId });

function registerAccepting(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/company-policies/open',
    access,
    response: OpenCompanyPolicy,
    handler: async ({ principal }) => {
      const { policy, left } = await openCompanyPolicy(db(), readerOf(principal));
      return { policy: policy && withWords(policy), left };
    },
  });

  api.route({
    method: 'post',
    path: '/me/company-policies/:id/accept',
    access,
    params: CompanyPolicyParams,
    body: AcceptPolicyBody,
    response: z.null(),
    status: 204,
    handler: async ({ principal, params, body }) => {
      const given = { policyId: params.id, version: body.version };
      const outcome = await acceptCompanyPolicy(db(), readerOf(principal), given);
      if (outcome === 'not_found') {
        throw noSuchPolicy();
      }
      if (outcome === 'changed') {
        throw new ApiError('conflict', CHANGED, [{ path: 'body.version', message: CHANGED }]);
      }
      return null;
    },
  });
}

function registerReading(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/company-policies',
    access,
    query: MyCompanyPoliciesQuery,
    response: MyCompanyPolicies,
    handler: async ({ principal, query }) => {
      const policies = await listMyPolicies(db(), readerOf(principal), query.search);
      return {
        items: policies.map(({ acceptedAt, ...policy }) => ({
          ...policy,
          acceptedAt: acceptedAt?.toISOString() ?? null,
        })),
      };
    },
  });

  api.route({
    method: 'get',
    path: '/me/company-policies/:id',
    access,
    params: CompanyPolicyParams,
    response: CompanyPolicyText,
    handler: async ({ principal, params }) => {
      const policy = await readMyPolicy(db(), principal.organisationId, params.id);
      if (!policy) {
        throw noSuchPolicy();
      }
      return withWords(policy);
    },
  });
}

/**
 * What the caller has to accept, and what they accepted. Nothing here, or anywhere in the API, holds
 * back another request: the web app asks for it before it draws a page.
 */
export function registerMyCompanyPolicyRoutes(api: Api, db: () => Database): void {
  registerAccepting(api, db);
  registerReading(api, db);
}
