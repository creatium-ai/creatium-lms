import type { ApiFailure } from '../../../../_api/admin-call';
import type { Reason } from '../_person/rules';

export type Refusal = Extract<ApiFailure, { kind: 'forbidden' | 'conflict' }>;

/** Someone else changed the email after this page was drawn. */
export const isEmailMoved = (refusal: Refusal): boolean =>
  refusal.kind === 'conflict' && refusal.paths?.includes('email') === true;

/** Why it was refused when they could not be read again, which is all that can be said then. */
export function plainReason(refusal: Refusal): Reason {
  if (isEmailMoved(refusal)) {
    return 'email_moved';
  }
  return refusal.kind === 'conflict' ? 'conflict' : 'not_allowed';
}
