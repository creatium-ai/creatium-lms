import 'server-only';
import {
  CompanyPolicies,
  CompanyPolicy,
  CompanyPolicyText,
  MyCompanyPolicies,
  OpenCompanyPolicy,
  PolicyPeople,
  type CompanyPolicyChangesBody,
  type NewCompanyPolicyBody,
  type PolicyPeopleShown,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi, type ApiCallContext } from './call';
import { callApiFile } from './call-file';

const POLICIES = '/company-policies';
const MINE = '/me/company-policies';
const one = (id: string): string => `${POLICIES}/${encodeURIComponent(id)}`;
const mine = (id: string): string => `${MINE}/${encodeURIComponent(id)}`;

/** Every page waits for this one, so not for long. */
const OPEN_TIMEOUT_MS = 2000;

/** The next policy the signed-in person has to accept, if there is one. */
export const readOpenPolicy = (context?: ApiCallContext) =>
  callApi(
    {
      method: 'GET',
      path: `${MINE}/open`,
      shape: OpenCompanyPolicy,
      timeoutMs: OPEN_TIMEOUT_MS,
    },
    context,
  );

export const acceptPolicy = (id: string, version: number, context?: ApiCallContext) =>
  callApi(
    { method: 'POST', path: `${mine(id)}/accept`, body: { version }, shape: z.null() },
    context,
  );

/** Every published policy, and what the signed-in person accepted. */
export const readMyPolicies = (context?: ApiCallContext) =>
  callApi({ method: 'GET', path: MINE, shape: MyCompanyPolicies }, context);

export const searchMyPolicies = (search: string) =>
  callApi({ method: 'GET', path: MINE, shape: MyCompanyPolicies, query: { search } });

export const readPolicyText = (id: string, context?: ApiCallContext) =>
  callApi({ method: 'GET', path: mine(id), shape: CompanyPolicyText }, context);

export const fetchPolicies = () => callAdminApi({ path: POLICIES, shape: CompanyPolicies });

export const fetchPolicy = (id: string) => callAdminApi({ path: one(id), shape: CompanyPolicy });

export const createPolicy = (body: NewCompanyPolicyBody) =>
  callAdminApi({ method: 'POST', path: POLICIES, body, shape: CompanyPolicy });

export const changePolicy = (id: string, body: CompanyPolicyChangesBody) =>
  callAdminApi({ method: 'PUT', path: one(id), body, shape: CompanyPolicy });

export const deletePolicyDraft = (id: string, revision: number) =>
  callAdminApi({
    method: 'DELETE',
    path: one(id),
    query: { revision: String(revision) },
    shape: z.null(),
  });

export const stopPolicy = (id: string, revision: number) =>
  callAdminApi({
    method: 'POST',
    path: `${one(id)}/stop`,
    body: { revision },
    shape: CompanyPolicy,
  });

export const fetchPolicyPeople = (
  id: string,
  query: { accepted?: PolicyPeopleShown; cursor?: string },
) => callAdminApi({ path: `${one(id)}/people`, query, shape: PolicyPeople });

export const fetchPolicyPeopleCsv = (id: string) =>
  callApiFile({ method: 'GET', path: `${one(id)}/people/export` });
