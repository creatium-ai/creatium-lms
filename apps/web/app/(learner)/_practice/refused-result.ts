'use client';

import { useCallback, useRef } from 'react';
import { isTransient, type ClientFailure } from '../_client/learner-api';

export type Saving =
  | 'none'
  | 'saving'
  | 'saved'
  | 'failed'
  | 'elsewhere'
  /** The sign-in ended before it was saved: it is still held here. */
  | 'signed_out'
  /** Refused after a new sign-in: of somebody else, or of a course launched again. Still held. */
  | 'unsure'
  /** The learner can no longer open the course. */
  | 'closed';

/** Only this page still has the result, and it can still be saved. */
export const isHeld = (saving: Saving): boolean =>
  saving === 'failed' || saving === 'signed_out' || saving === 'unsure';

const SIGNED_OUT = 'unauthenticated';
const CLOSED = new Set(['not_enrolled', 'course_not_published', 'access_ended']);
// Launched again in another tab or on another device: the server takes only the latest launch. It
// answers the same for a launch of somebody else.
const NOT_THEIRS = 'not_found';
const SOMEBODY_ELSE = new Set([NOT_THEIRS, 'not_registered', 'company_changed']);

/** What a refusal leaves to say beside the session; null when the whole page has to give way. */
function savingAfter(failure: ClientFailure, wasSignedOut: boolean): Saving | null {
  if (isTransient(failure)) {
    return 'failed';
  }
  if (failure.code === SIGNED_OUT) {
    return 'signed_out';
  }
  if (CLOSED.has(failure.code)) {
    return 'closed';
  }
  if (wasSignedOut && SOMEBODY_ELSE.has(failure.code)) {
    return 'unsure';
  }
  return failure.code === NOT_THEIRS ? 'elsewhere' : null;
}

/** The same, for one session: it remembers that the sign-in ended while it was open. */
export function useRefusal(): (failure: ClientFailure) => Saving | null {
  const wasSignedOut = useRef(false);
  return useCallback((failure) => {
    const saving = savingAfter(failure, wasSignedOut.current);
    wasSignedOut.current ||= saving === 'signed_out';
    return saving;
  }, []);
}
