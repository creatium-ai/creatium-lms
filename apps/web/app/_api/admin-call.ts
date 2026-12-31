import 'server-only';
import {
  companyLimitMessage,
  MOVE_FINISHING_MESSAGE,
  MOVE_WAITING_MESSAGE,
  type CompanyLimitKind,
  type ErrorCode,
} from '@open-lms/contracts';
import { callApi, type ApiCall, type ApiCallContext, type ApiFailure as Failure } from './call';

export interface CompanyLimit {
  kind: 'company_limit';
  message: string;
  /** Set where a form says it at a field of its own. */
  of?: 'categories';
}

/** Why a call to the API gave no data, as the reasons the admin screens have words for. */
export type ApiFailure =
  | { kind: 'signed_out' }
  | { kind: 'account'; state: AccountState }
  | { kind: 'forbidden' }
  /** `paths` names what is gone, when that is not what the call is about. */
  | { kind: 'not_found'; paths?: string[] }
  /**
   * Refused as things stand; `paths` names what, as `body.name` or `children`, when the API says.
   * `circle`: the titles of courses that would give each other.
   */
  | {
      kind: 'conflict';
      paths?: string[];
      companyLimit?: CompanyLimit;
      circle?: string[];
      /** Stands for the people who would lose something. */
      peopleHash?: string;
    }
  /** The API refused the input; `paths` names what, as `body.email` or `query.cursor`. */
  | { kind: 'invalid'; paths: string[] }
  /** The API stopped a search that took too long. */
  | { kind: 'too_broad' }
  | { kind: 'unavailable'; reason: 'auth' | 'network' }
  /** The API said yes in a shape this build cannot read: a change may have been made. */
  | { kind: 'unreadable'; requestId: string | null }
  | { kind: 'error'; requestId: string | null };

/** A write may have succeeded despite an unusable reply. */
export const couldHaveSaved = (failure: ApiFailure): boolean =>
  failure.kind === 'unreadable' ||
  failure.kind === 'error' ||
  (failure.kind === 'unavailable' && failure.reason === 'network');

export type AccountState =
  'not_registered' | 'email_not_verified' | 'deactivated' | 'company_closed' | 'company_changed';
export type ApiResult<T> = { ok: true; data: T } | ({ ok: false } & ApiFailure);
export type ApiSession = ApiCallContext;

export interface ApiRequest<T> extends Omit<ApiCall<T>, 'method'> {
  /** Defaults to GET. */
  method?: ApiCall<T>['method'];
}

const NO_ANSWER = 0;
const FORBIDDEN = 403;

interface Refusal {
  status: number;
  failure: (from: Failure) => ApiFailure;
}
const account = (state: AccountState, status = FORBIDDEN): Refusal => ({
  status,
  failure: () => ({ kind: 'account', state }),
});

const companyLimit = (kind: CompanyLimitKind): Refusal => ({
  status: 409,
  failure: ({ limit, refused, requestId }) =>
    limit
      ? {
          kind: 'conflict',
          companyLimit: {
            kind: 'company_limit',
            message: companyLimitMessage(kind, limit, refused),
            ...(kind === 'categories' && { of: kind }),
          },
        }
      : { kind: 'error', requestId },
});

// The screens show this message in their own place, like that of a limit.
const duringMove = (message: string): Refusal => ({
  status: 409,
  failure: () => ({ kind: 'conflict', companyLimit: { kind: 'company_limit', message } }),
});

const conflict: Refusal = {
  status: 409,
  failure: ({ paths = [], peopleHash }) => ({
    kind: 'conflict',
    ...(paths.length > 0 && { paths }),
    ...(peopleHash && { peopleHash }),
  }),
};

// A status and its code must agree: a proxy's own 404 page is an error, not "no such person".
const REFUSALS: Partial<Record<ErrorCode, Refusal>> = {
  unauthenticated: { status: 401, failure: () => ({ kind: 'signed_out' }) },
  forbidden: { status: FORBIDDEN, failure: () => ({ kind: 'forbidden' }) },
  not_registered: account('not_registered'),
  email_not_verified: account('email_not_verified'),
  deactivated: account('deactivated'),
  company_closed: account('company_closed'),
  company_changed: account('company_changed', 409),
  company_people_limit: companyLimit('people'),
  company_storage_limit: companyLimit('storage'),
  company_categories_limit: companyLimit('categories'),
  move_finishing: duringMove(MOVE_FINISHING_MESSAGE),
  move_waiting: duringMove(MOVE_WAITING_MESSAGE),
  not_found: {
    status: 404,
    failure: ({ paths = [] }) =>
      paths.length > 0 ? { kind: 'not_found', paths } : { kind: 'not_found' },
  },
  conflict,
  // `paths` names the lesson.
  item_not_openable: conflict,
  course_circle: {
    status: 409,
    failure: ({ circle = [] }) => ({ kind: 'conflict', circle }),
  },
  validation_failed: {
    status: 400,
    failure: ({ paths = [] }) => ({ kind: 'invalid', paths }),
  },
  query_too_broad: { status: 400, failure: () => ({ kind: 'too_broad' }) },
  auth_unavailable: { status: 503, failure: () => ({ kind: 'unavailable', reason: 'auth' }) },
};

const saidYes = (status: number): boolean => status >= 200 && status < 300;

/** A failed call's reason, for a caller that reads one code of its own first. */
export function reasonOf(failure: Failure, method: string): ApiFailure {
  const { code, status, requestId } = failure;
  if (code === 'unreachable') {
    return { kind: 'unavailable', reason: 'network' };
  }
  const refusal = code === 'unexpected' ? undefined : REFUSALS[code];
  if (refusal?.status === status) {
    return refusal.failure(failure);
  }
  if (status !== NO_ANSWER) {
    // The path can hold a search, so only the method, status and reference are logged.
    console.error(`API ${method} answered ${status} (reference ${requestId ?? 'none'}).`);
  }
  return { kind: saidYes(status) ? 'unreadable' : 'error', requestId };
}

/** `callApi` for the admin screens: the same call, with a failure said as a reason to show. */
export async function callAdminApi<T>(
  request: ApiRequest<T>,
  session?: ApiSession,
): Promise<ApiResult<T>> {
  const method = request.method ?? 'GET';
  const answer = await callApi({ ...request, method }, session);
  return answer.ok ? answer : { ok: false, ...reasonOf(answer.failure, method) };
}

export type Told<T, Kind extends string> = ApiResult<T> | { ok: false; kind: Kind };

/** One call whose answer has a code of its own to tell apart. */
export async function telling<T, Kind extends string>(
  call: ApiCall<T>,
  code: string,
  kind: Kind,
  session?: ApiSession,
): Promise<Told<T, Kind>> {
  const answer = await callApi(call, session);
  if (answer.ok) {
    return answer;
  }
  return answer.failure.code === code
    ? { ok: false, kind }
    : { ok: false, ...reasonOf(answer.failure, call.method) };
}
