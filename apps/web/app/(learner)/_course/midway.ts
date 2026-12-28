import type { ClientFailure } from '../_client/learner-api';
import type { MessageKind } from '../_ui/state-copy';

export interface Midway {
  kind: MessageKind;
  requestId: string | null;
}

export type Refusal = Pick<ClientFailure, 'code' | 'requestId'>;

// These are about the person, not the course: the page guard draws them.
const FOR_THE_GUARD = new Set([
  'company_closed',
  'company_changed',
  'deactivated',
  'not_registered',
  'email_not_verified',
]);
const MIDWAY: Readonly<Record<string, MessageKind>> = {
  unauthenticated: 'signed_out_midway',
  not_enrolled: 'unenrolled_midway',
  course_not_published: 'unpublished_midway',
  access_ended: 'access_ended',
  not_found: 'course_not_found',
  item_not_found: 'item_not_found',
};

export const isForTheGuard = ({ code }: Refusal): boolean => FOR_THE_GUARD.has(code);

/** What takes the place of a course that can no longer be shown. */
export function midwayOf({ code, requestId }: Refusal): Midway {
  const kind = MIDWAY[code];
  return kind ? { kind, requestId: null } : { kind: 'error_midway', requestId };
}
