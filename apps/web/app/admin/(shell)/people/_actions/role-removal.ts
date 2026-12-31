import 'server-only';
import {
  ADMIN_GRANTS_CHANGED,
  PERSON_ROLE_CHANGED,
  type Person,
  type PersonRoleGiven,
} from '@open-lms/contracts';
import { type ApiResult } from '../../../../_api/admin-call';
import { SHOWN_ADMIN } from '../../../../_api/one-admin';
import { removeReviewedAdmin, setPersonRole } from '../../../../_api/people';
import { type PersonAction } from '../_person/rules';
import { type Refusal } from './email-moved';

export const roleNeedsReview = (why: Refusal): boolean =>
  why.kind === 'conflict' && (why.paths?.includes(PERSON_ROLE_CHANGED) ?? false);

export const adminNeedsReview = (why: Refusal): boolean =>
  why.kind === 'conflict' && (why.paths?.includes(ADMIN_GRANTS_CHANGED) ?? false);

const ADMIN_REVIEW_REFUSAL = {
  kind: 'conflict',
  paths: [ADMIN_GRANTS_CHANGED],
} satisfies Refusal;

async function removeReviewed(
  id: string,
  review: NonNullable<Person['adminGrantReview']>,
): Promise<ApiResult<PersonRoleGiven>> {
  const answer = await removeReviewedAdmin(id, review);
  // Older servers also return 404 for this route even if the person is still there.
  // Treat it as a review refusal so the caller checks that the person still exists.
  return !answer.ok && answer.kind === 'not_found'
    ? { ok: false, ...ADMIN_REVIEW_REFUSAL }
    : answer;
}

/** The person dialog must carry its reviewed grant. The Roles directory gives a direct instruction. */
export function removePersonRole(
  id: string,
  { role, mode, grant, adminGrantReview }: Extract<PersonAction, { kind: 'remove_role' }>,
): Promise<ApiResult<PersonRoleGiven>> {
  if (mode === 'current') {
    return setPersonRole(id, role, false);
  }
  if (role === SHOWN_ADMIN) {
    return adminGrantReview === undefined
      ? Promise.resolve({ ok: false, ...ADMIN_REVIEW_REFUSAL })
      : removeReviewed(id, adminGrantReview);
  }
  return grant === undefined
    ? Promise.resolve({ ok: false, kind: 'conflict', paths: [PERSON_ROLE_CHANGED] })
    : setPersonRole(id, role, false, undefined, grant);
}
