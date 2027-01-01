import 'server-only';
import {
  BadgeChangesBody,
  BadgeParams,
  BadgePersonParams,
  BadgeSeen,
  NewBadgeBody,
  type Badge,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import {
  changeBadge,
  createBadge,
  deleteBadge,
  giveBadge,
  takeBadgeBack,
} from '../../../../../_api/badges';
import { BADGES_PATH } from '../_copy';
import type { BadgeReason } from '../_reasons';

export interface Refused {
  kind: 'refused';
  reason: BadgeReason;
  /** The API's reference for an error, for support. */
  requestId: string | null;
  /** In place of the words for `reason`, where the API said which limit it is. */
  message?: string;
}

const refused = (reason: BadgeReason, requestId: string | null = null): Refused => ({
  kind: 'refused',
  reason,
  requestId,
});

const REASONS: Readonly<Record<ApiFailure['kind'], BadgeReason>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'not_allowed',
  not_found: 'gone',
  conflict: 'busy',
  invalid: 'failed',
  too_broad: 'failed',
  unavailable: 'unreachable',
  // The API said yes, so the change may have been made.
  unreadable: 'unreachable',
  error: 'failed',
};
const CONFLICTS: Readonly<Record<string, BadgeReason>> = {
  limit: 'full',
  'body.revision': 'moved',
  'body.key': 'made_otherwise',
  'body.goal': 'no_goal',
  people: 'given',
  active: 'inactive',
};

function whyNot(failure: ApiFailure): Refused {
  if (failure.kind === 'conflict' && failure.companyLimit) {
    return { ...refused('failed'), message: failure.companyLimit.message };
  }
  const paths = 'paths' in failure ? (failure.paths ?? []) : [];
  const named = failure.kind === 'conflict' ? paths.flatMap((path) => CONFLICTS[path] ?? []) : [];
  const requestId = failure.kind === 'error' ? failure.requestId : null;
  return refused(named[0] ?? REASONS[failure.kind], requestId);
}

function send(id: unknown, input: unknown): Promise<ApiResult<Badge>> | null {
  if (id === null) {
    const body = NewBadgeBody.safeParse(input);
    return body.success ? createBadge(body.data) : null;
  }
  const params = BadgeParams.safeParse({ id });
  const body = BadgeChangesBody.safeParse(input);
  return params.success && body.success ? changeBadge(params.data.id, body.data) : null;
}

/** Makes a badge, without an `id`, or changes one. */
export async function saveBadge(
  id: unknown,
  input: unknown,
): Promise<{ kind: 'saved'; badge: Badge } | Refused> {
  const answer = await send(id, input);
  if (answer === null) {
    return refused('failed');
  }
  if (!answer.ok) {
    return whyNot(answer);
  }
  revalidatePath(BADGES_PATH);
  return { kind: 'saved', badge: answer.data };
}

async function done(call: Promise<ApiResult<null>> | null): Promise<{ kind: 'done' } | Refused> {
  const answer = await call;
  if (answer === null) {
    return refused('failed');
  }
  if (!answer.ok) {
    return whyNot(answer);
  }
  revalidatePath(BADGES_PATH);
  return { kind: 'done' };
}

/** Deletes a badge as it was shown. */
export function removeBadge(id: unknown, revision: unknown) {
  const params = BadgeParams.safeParse({ id });
  const seen = BadgeSeen.safeParse({ revision: String(revision) });
  return done(
    params.success && seen.success ? deleteBadge(params.data.id, seen.data.revision) : null,
  );
}

export function giveTo(id: unknown, userId: unknown) {
  const params = BadgePersonParams.safeParse({ id, userId });
  return done(params.success ? giveBadge(params.data.id, params.data.userId) : null);
}

export function takeFrom(id: unknown, userId: unknown) {
  const params = BadgePersonParams.safeParse({ id, userId });
  return done(params.success ? takeBadgeBack(params.data.id, params.data.userId) : null);
}
