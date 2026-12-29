import 'server-only';
import { ERROR_CODES, type ErrorCode } from '@open-lms/contracts';
import { z } from 'zod';
import { apiBaseUrl, getAccessToken, isRenewalPending } from '../_auth/session';
import { companyHeaders } from '../_lms/open-lms';
import { toSafeReference } from './reference';

/**
 * Why a call failed: one of the API's own codes, `unreachable` when no answer came, or
 * `unexpected` for an answer this build cannot read. Never the API's own words.
 */
export type FailureCode = ErrorCode | 'unreachable' | 'unexpected';

export interface ApiFailure {
  code: FailureCode;
  /** The HTTP status the API answered with; 0 when there was no answer. */
  status: number;
  /** A reference support can look up; safe to show. */
  requestId: string | null;
  /** What the API refused, as `body.email` or `query.cursor`, when it said. */
  paths?: string[];
  lmsLimit?: 'full' | 'account_limit';
  /** Only for `course_circle`: the titles of the courses, in the order of the circle. */
  circle?: string[];
  /** Only for a company limit. Never pass a server's own words to the page. */
  limit?: number;
  refused?: number;
  /** Seconds to wait before another try, when the API said. */
  retryAfter?: number;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; failure: ApiFailure };

export interface ApiCall<T> {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  query?: Readonly<Record<string, string | undefined>>;
  body?: unknown;
  /** A file to send as it is, in place of a JSON `body`. */
  file?: { type: string; bytes: ArrayBuffer };
  /** The agreed shape of the answer. Anything it does not name is dropped. */
  shape: z.ZodType<T>;
  /** For a call the API works on for longer before it answers; eight seconds otherwise. */
  timeoutMs?: number;
  signal?: AbortSignal;
}
/** A call whose answer is read some other way than as JSON. */
export type ApiAsk = Omit<ApiCall<unknown>, 'shape'>;

export interface ApiCallContext {
  /** The sign-in could not be renewed just now, which is not the same as being signed out. */
  renewalPending?: boolean;
  token: string | null;
  baseUrl: string | null;
  /** Which LMS is meant: see `companyHeaders`. */
  company?: Readonly<Record<string, string>>;
  fetch?: typeof fetch;
}

const TIMEOUT_MS = 8000;
const AUTH_UNAVAILABLE = 503;
const SIGNED_OUT = 401;
const TOO_MANY = 429;
const NO_ANSWER = 0;
const REQUEST_ID_HEADER = 'x-request-id';

const FailureBody = z.object({
  error: z.object({
    code: z.string(),
    requestId: z.string().optional(),
    limit: z.int().positive().optional().catch(undefined),
    refused: z.int().positive().optional().catch(undefined),
    details: z
      .array(z.object({ path: z.string(), message: z.unknown().optional() }))
      .optional()
      .catch(undefined),
  }),
});

const failed = <T>(
  code: FailureCode,
  status: number,
  requestId: string | null,
  paths?: string[],
): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId, ...(paths ? { paths } : {}) },
});

const knownCode = (code: string | undefined): FailureCode =>
  ERROR_CODES.find((known) => known === code) ?? 'unexpected';

function addressOf(baseUrl: string, call: ApiAsk): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(call.query ?? {})) {
    if (value !== undefined) {
      query.set(name, value);
    }
  }
  const text = query.toString();
  return `${baseUrl}${call.path}${text ? `?${text}` : ''}`;
}

function requestOf(token: string, call: ApiAsk, company: ApiCallContext['company']): RequestInit {
  const headers: Record<string, string> = {
    ...company,
    authorization: `Bearer ${token}`,
    accept: 'application/json',
  };
  const json = call.body === undefined ? undefined : JSON.stringify(call.body);
  if (call.file) {
    headers['content-type'] = call.file.type;
  } else if (json !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const timeout = AbortSignal.timeout(call.timeoutMs ?? TIMEOUT_MS);
  return {
    method: call.method,
    headers,
    body: call.file?.bytes ?? json,
    cache: 'no-store',
    signal: call.signal ? AbortSignal.any([timeout, call.signal]) : timeout,
  };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** What an answer of the API says, whichever way it was asked. */
export async function readAnswer<T>(
  response: Response,
  shape: z.ZodType<T>,
): Promise<ApiResult<T>> {
  const json = await readJson(response);
  const headerId = response.headers.get(REQUEST_ID_HEADER);
  if (response.ok) {
    const body = shape.safeParse(json);
    return body.success
      ? { ok: true, data: body.data }
      : failed('unexpected', response.status, toSafeReference(headerId));
  }
  const failure = readFailure<T>(response.status, json, headerId);
  const retryAfter = Number(response.headers.get('retry-after'));
  return !failure.ok &&
    response.status === TOO_MANY &&
    Number.isSafeInteger(retryAfter) &&
    retryAfter > 0
    ? { ok: false, failure: { ...failure.failure, retryAfter } }
    : failure;
}

function lmsLimitOf({ details }: z.infer<typeof FailureBody>['error']): ApiFailure['lmsLimit'] {
  const reason = details?.find(({ path }) => path === 'companies')?.message;
  return reason === 'full' || reason === 'account_limit' ? reason : undefined;
}

const COMPANY_LIMITS: ReadonlySet<FailureCode> = new Set([
  'company_people_limit',
  'company_storage_limit',
  'company_categories_limit',
]);

const circleOf = ({ details = [] }: z.infer<typeof FailureBody>['error']): string[] =>
  details.map(({ message }) => message).filter((title) => typeof title === 'string');

function readFailure<T>(status: number, json: unknown, headerId: string | null): ApiResult<T> {
  const parsed = FailureBody.safeParse(json);
  if (!parsed.success) {
    return failed('unexpected', status, toSafeReference(headerId));
  }
  const { error } = parsed.data;
  const requestId = toSafeReference(error.requestId ?? headerId);
  const paths = error.details?.map((detail) => detail.path);
  const code = knownCode(error.code);
  const lmsLimit = lmsLimitOf(error);
  if (code === 'conflict' && lmsLimit) {
    return { ok: false, failure: { code, status, requestId, paths, lmsLimit } };
  }
  if (code === 'course_circle') {
    return { ok: false, failure: { code, status, requestId, circle: circleOf(error) } };
  }
  if (status === 409 && error.limit && COMPANY_LIMITS.has(code)) {
    const { limit, refused } = error;
    return { ok: false, failure: { code, status, requestId, limit, refused } };
  }
  return failed(code, status, requestId, paths);
}

async function contextOfRequest(): Promise<ApiCallContext> {
  return {
    token: await getAccessToken(),
    renewalPending: await isRenewalPending(),
    baseUrl: apiBaseUrl(),
    company: await companyHeaders(),
  };
}

/** Sends a call as the signed-in person: the API's own answer, or why there is none. */
export async function askApi(call: ApiAsk, context?: ApiCallContext): Promise<ApiResult<Response>> {
  const {
    token,
    renewalPending,
    baseUrl,
    company,
    fetch: send = fetch,
  } = context ?? (await contextOfRequest());
  if (token === null) {
    return renewalPending
      ? failed('auth_unavailable', AUTH_UNAVAILABLE, null)
      : failed('unauthenticated', SIGNED_OUT, null);
  }
  if (baseUrl === null) {
    console.error('API_BASE_URL is not set, so the web app cannot reach the API.');
    return failed('unexpected', NO_ANSWER, null);
  }
  try {
    return {
      ok: true,
      data: await send(addressOf(baseUrl, call), requestOf(token, call, company)),
    };
  } catch {
    return failed('unreachable', NO_ANSWER, null);
  }
}

/**
 * One call to the LMS API as the signed-in person, made on the web server. The token comes from
 * the session seam and goes nowhere but the `authorization` header.
 */
export async function callApi<T>(
  call: ApiCall<T>,
  context?: ApiCallContext,
): Promise<ApiResult<T>> {
  const asked = await askApi(call, context);
  return asked.ok ? readAnswer(asked.data, call.shape) : asked;
}
