import 'server-only';
import { loadMe } from '../../../../_api/me';
import { fetchPerson } from '../../../../_api/people';
import { whyConflict, whyForbidden, type PersonAction } from '../_person/rules';
import { type ChangeResult } from './change';
import { isEmailMoved, plainReason, type Refusal } from './email-moved';
import { whyOwnRefused, type OwnRefusal } from './own-refusals';
import { adminNeedsReview, roleNeedsReview } from './role-removal';

// The states of `/me` that the shell answers with a page of its own.
const NO_SESSION: ReadonlySet<string> = new Set([
  'signed_out',
  'not_registered',
  'email_not_verified',
  'deactivated',
  'company_closed',
  'company_changed',
]);

const ownRefusalOf = (action: PersonAction, why: Refusal): OwnRefusal | null =>
  action.kind === 'edit' && why.kind === 'conflict'
    ? whyOwnRefused(action.changes, why.paths ?? [])
    : null;

function refusalWithCurrent(
  action: PersonAction,
  why: Refusal,
  me: Awaited<ReturnType<typeof loadMe>>,
  fresh: Awaited<ReturnType<typeof fetchPerson>>,
): ChangeResult {
  if (adminNeedsReview(why)) {
    return { kind: 'refused', reason: 'admin_review_needed', person: fresh.ok ? fresh.data : null };
  }
  if (roleNeedsReview(why)) {
    return { kind: 'refused', reason: 'role_changed', person: fresh.ok ? fresh.data : null };
  }
  const own = ownRefusalOf(action, why);
  if (!fresh.ok) {
    return { kind: 'refused', reason: plainReason(why), ...own, person: null };
  }
  const person = fresh.data;
  if (own) {
    return { kind: 'refused', person, ...own };
  }
  if (why.kind === 'conflict') {
    const reason = isEmailMoved(why) ? 'email_moved' : whyConflict(action, person);
    return { kind: 'refused', reason, person };
  }
  const reason = me.kind === 'ok' ? whyForbidden(action, me.me, person) : 'not_allowed';
  return { kind: 'refused', reason, person };
}

export async function refusal(
  id: string,
  action: PersonAction,
  why: Refusal,
): Promise<ChangeResult> {
  const current =
    roleNeedsReview(why) || adminNeedsReview(why)
      ? fetchPerson(id, undefined, true)
      : fetchPerson(id);
  const [me, fresh] = await Promise.all([loadMe(), current]);
  if (NO_SESSION.has(me.kind)) {
    return { kind: 'signed_out' };
  }
  if (!fresh.ok && fresh.kind === 'not_found') {
    return { kind: 'gone' };
  }
  return refusalWithCurrent(action, why, me, fresh);
}
