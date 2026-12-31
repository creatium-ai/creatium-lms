import 'server-only';
import { PERSON_ROLE_CHANGED, type PersonRoleGiven } from '@open-lms/contracts';
import { type ApiResult } from '../../../../_api/admin-call';
import { SHOWN_ADMIN } from '../../../../_api/one-admin';
import { setPersonRole } from '../../../../_api/people';
import { type PersonAction } from '../_person/rules';
import { type Refusal } from './email-moved';

export const roleNeedsReview = (why: Refusal): boolean =>
  why.kind === 'conflict' && (why.paths?.includes(PERSON_ROLE_CHANGED) ?? false);

/** The person dialog must carry its reviewed grant. The Roles directory gives a direct instruction. */
export function removePersonRole(
  id: string,
  { role, mode, grant }: Extract<PersonAction, { kind: 'remove_role' }>,
): Promise<ApiResult<PersonRoleGiven>> {
  if (mode === 'current' || role === SHOWN_ADMIN) {
    return setPersonRole(id, role, false);
  }
  return grant === undefined
    ? Promise.resolve({ ok: false, kind: 'conflict', paths: [PERSON_ROLE_CHANGED] })
    : setPersonRole(id, role, false, undefined, grant);
}
