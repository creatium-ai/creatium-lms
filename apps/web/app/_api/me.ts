import 'server-only';
import { randomUUID } from 'node:crypto';
import { PERMISSIONS, ROLES, UNIT_PERMISSIONS } from '@open-lms/contracts';
import { cache } from 'react';
import { z } from 'zod';
import { apiBaseUrl, getAccessToken, isRenewalPending } from '../_auth/session';
import { companyHeaders } from '../_lms/open-lms';
import type { Me, MeResult } from './me-types';
import { toSafeReference } from './reference';

export type { Me, MeResult, UnitRoleHeld } from './me-types';

export interface MeRequest {
  token: string | null;
  /** The sign-in could not be renewed just now, which is not the same as being signed out. */
  renewalPending?: boolean;
  baseUrl: string | null;
  /** Which LMS is meant: see `companyHeaders`. */
  company?: Readonly<Record<string, string>>;
  fetch?: typeof fetch;
}

const TIMEOUT_MS = 8000;
const UNAUTHENTICATED = 401;
const FORBIDDEN = 403;
const CONFLICT = 409;
const UNAVAILABLE = 503;
const AUTH_UNAVAILABLE = { kind: 'unavailable', reason: 'auth' } as const;
const REQUEST_ID_HEADER = 'x-request-id';

// Wider than the contract on purpose: a role or permission added to the API later must not
// make an older web build fail. Names this build does not know are dropped below.
const MeBody = z.object({
  id: z.string(),
  organisationId: z.string(),
  email: z.string(),
  displayName: z.string().nullable(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
  unitRoles: z
    .array(z.object({ orgUnitId: z.string(), role: z.string(), permissions: z.array(z.string()) }))
    .optional(),
  adminNeedsCode: z.string().optional(),
  manyLms: z.boolean().optional(),
  hasCatalog: z.boolean().optional(),
  hasCommunity: z.boolean().optional(),
  catalogCheckFailed: z.boolean().optional(),
  onlyCourse: z.string().optional(),
});

const FailureBody = z.object({
  error: z.object({
    code: z.string(),
    requestId: z.string().optional(),
    limit: z.int().positive().optional().catch(undefined),
  }),
});

const REFUSALS: Readonly<Record<string, MeResult>> = {
  not_registered: { kind: 'not_registered' },
  email_not_verified: { kind: 'email_not_verified' },
  deactivated: { kind: 'deactivated' },
  company_closed: { kind: 'company_closed' },
  forbidden: { kind: 'forbidden' },
  company_changed: { kind: 'company_changed' },
  invite_not_accepted: { kind: 'invite_not_accepted' },
};

const known = <T extends string>(all: readonly T[], given: readonly string[]): T[] =>
  all.filter((name) => given.includes(name));

function toMe(body: z.infer<typeof MeBody>): Me {
  const unitRoles = (body.unitRoles ?? []).map((held) => ({
    orgUnitId: held.orgUnitId,
    role: held.role,
    permissions: known(UNIT_PERMISSIONS, held.permissions),
  }));
  return {
    id: body.id,
    organisationId: body.organisationId,
    email: body.email,
    displayName: body.displayName,
    roles: known(ROLES, body.roles),
    permissions: known(PERMISSIONS, body.permissions),
    ...(unitRoles.length > 0 ? { unitRoles } : {}),
    ...(body.adminNeedsCode
      ? { adminNeedsCode: body.adminNeedsCode === 'school' ? 'school' : 'local' }
      : {}),
    ...(body.manyLms ? { manyLms: true as const } : {}),
    ...(body.hasCatalog ? { hasCatalog: true as const } : {}),
    ...(body.onlyCourse ? { onlyCourse: body.onlyCourse } : {}),
    ...(body.hasCommunity ? { hasCommunity: true as const } : {}),
    ...(body.catalogCheckFailed ? { catalogCheckFailed: true as const } : {}),
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function requestIdOf(
  response: Response,
  failure: z.infer<typeof FailureBody> | null,
): string | null {
  return toSafeReference(failure?.error.requestId ?? response.headers.get(REQUEST_ID_HEADER));
}

function refusalOf(status: number, code: string | undefined): MeResult | null {
  if (status === UNAUTHENTICATED) {
    return { kind: 'signed_out' };
  }
  if (status === FORBIDDEN || status === CONFLICT) {
    return code !== undefined && Object.hasOwn(REFUSALS, code) ? (REFUSALS[code] ?? null) : null;
  }
  if (status === UNAVAILABLE && code === 'auth_unavailable') {
    return AUTH_UNAVAILABLE;
  }
  return null;
}

function resultOf(response: Response, json: unknown): MeResult {
  if (response.ok) {
    const body = MeBody.safeParse(json);
    return body.success
      ? { kind: 'ok', me: toMe(body.data) }
      : { kind: 'error', requestId: requestIdOf(response, null) };
  }
  const parsed = FailureBody.safeParse(json);
  const failure = parsed.success ? parsed.data : null;
  if (
    response.status === CONFLICT &&
    failure?.error.code === 'company_people_limit' &&
    failure.error.limit
  ) {
    return { kind: 'company_people_limit', limit: failure.error.limit };
  }
  return (
    refusalOf(response.status, failure?.error.code) ?? {
      kind: 'error',
      requestId: requestIdOf(response, failure),
    }
  );
}

/** Asks the API who is signed in and turns every answer, or none, into one of the shell's states. */
export async function fetchMe(request: MeRequest): Promise<MeResult> {
  const { token, renewalPending, baseUrl, company, fetch: send = fetch } = request;
  if (token === null) {
    return renewalPending ? AUTH_UNAVAILABLE : { kind: 'signed_out' };
  }
  if (baseUrl === null) {
    const reference = `config-${randomUUID().slice(0, 8)}`;
    console.error(
      `API_BASE_URL is not set, so the web app cannot reach the API (reference ${reference}).`,
    );
    return { kind: 'not_configured', reference };
  }
  let response: Response;
  let text: string;
  try {
    response = await send(`${baseUrl}/me`, {
      headers: { ...company, authorization: `Bearer ${token}`, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The body can still time out or break off after the headers have arrived.
    text = await response.text();
  } catch {
    return { kind: 'unavailable', reason: 'network' };
  }
  return resultOf(response, parseJson(text));
}

/** `/me` for the current request. React caches it, so the layout and the page share one call. */
export const loadMe = cache(async (): Promise<MeResult> =>
  fetchMe({
    token: await getAccessToken(),
    renewalPending: await isRenewalPending(),
    baseUrl: apiBaseUrl(),
    company: await companyHeaders(),
  }),
);
