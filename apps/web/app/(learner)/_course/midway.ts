import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import { closedWords, endedWords } from '../_courses/access';
import type { MessageKind } from '../_ui/state-copy';
import type { Playable } from './use-course';

export interface Midway {
  kind: MessageKind;
  requestId: string | null;
  /** Work done before had not reached the server, so the message does not say that it is saved. */
  unsaved?: boolean;
}

export type Refusal = Pick<ClientFailure, 'code' | 'requestId'> &
  Pick<Midway, 'unsaved'> & {
    /** A lost write may have changed the pages kept for Back. */
    refreshOnLeave?: true;
  };

/** The read after a lost confirmation can still tell why the learner cannot continue. */
export function afterLostConfirmation(read: ClientResult<Playable>): Refusal | null {
  if (!read.ok) {
    return isTransient(read.failure) ? null : { ...read.failure, unsaved: true };
  }
  const { attempt, ended } = read.data;
  return ended ? { code: 'access_ended', requestId: null, unsaved: !attempt?.completedAt } : null;
}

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
  // Said by the preview, where a course can be gone while a lesson of it is opened.
  course_not_found: 'course_not_found',
  item_not_found: 'item_not_found',
};

export const isForTheGuard = ({ code }: Refusal): boolean => FOR_THE_GUARD.has(code);

/** What takes the place of a course that can no longer be shown. */
export function midwayOf({ code, requestId, unsaved }: Refusal): Midway {
  const kind = MIDWAY[code];
  return kind ? { kind, requestId: null, unsaved } : { kind: 'error_midway', requestId, unsaved };
}

export const MAYBE_LOST = 'Your latest work here may not have been saved.';

/** What happened, without the usual word that the work is saved. */
const WHILE_UNSAVED: Partial<Record<MessageKind, string>> = {
  unenrolled_midway: 'Your enrollment was removed while you were here.',
  unpublished_midway: 'It was taken offline while you were here.',
  item_not_found: 'It may have been taken out, or the link may be old.',
  signed_out_midway: 'Your sign-in ended while you were here. Sign in again to carry on.',
  error_midway: 'Try again. If it keeps happening, tell support what you were doing and when.',
};

/** The words of a message where the usual ones are not enough: undefined where they are. */
export function midwayWords({ kind, unsaved }: Midway, endsAt?: string): string | undefined {
  if (kind === 'access_ended') {
    return unsaved ? `${endedWords(endsAt)} ${MAYBE_LOST}` : closedWords(endsAt);
  }
  const reason = unsaved ? WHILE_UNSAVED[kind] : undefined;
  return reason && `${reason} ${MAYBE_LOST}`;
}
