import type { ApiFailure } from '../../../../_api/admin-call';
import type { Reason } from '../_person/rules';

export type Refusal = Extract<ApiFailure, { kind: 'forbidden' | 'conflict' }>;

/** Which detail someone else changed while the form was open. */
export function movedReason(refusal: Refusal): 'name_moved' | 'email_moved' | undefined {
  if (refusal.kind !== 'conflict') {
    return undefined;
  }
  if (refusal.paths?.includes('displayName')) {
    return 'name_moved';
  }
  return refusal.paths?.includes('email') ? 'email_moved' : undefined;
}

/** Why it was refused when they could not be read again, which is all that can be said then. */
export function plainReason(refusal: Refusal): Reason {
  return movedReason(refusal) ?? (refusal.kind === 'conflict' ? 'conflict' : 'not_allowed');
}
