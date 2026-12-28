import type { ClientFailure, ClientResult } from './learner-api';
import { mayBeSaved } from './may-be-saved';

/** The button beside `UNSURE_MESSAGE`, for when nobody could say what is stored. */
export const LOOK_AGAIN = 'Look again';

/** Status 0, as for no answer at all: trying again is the thing to do. */
const NOT_SAVED: ClientFailure = { code: 'not_saved', status: 0, requestId: null };

export type Settled<T> =
  | { isMade: true; now: T }
  /** `isUnsure`: it may be stored all the same, and looking again can tell. */
  | { isMade: false; isUnsure: boolean; failure: ClientFailure };

/**
 * What came of a change that failed. One whose answer was lost may be stored all the same, so what
 * is stored says it, and not the lost answer: a page must not show a yes as a no.
 */
export async function whatIsStored<T>(
  failure: ClientFailure,
  read: () => Promise<ClientResult<T>>,
  isMade: (now: T) => boolean,
): Promise<Settled<T>> {
  if (!mayBeSaved(failure)) {
    return { isMade: false, isUnsure: false, failure };
  }
  const stored = await read();
  if (!stored.ok) {
    return { isMade: false, isUnsure: true, failure };
  }
  return isMade(stored.data)
    ? { isMade: true, now: stored.data }
    : { isMade: false, isUnsure: false, failure: NOT_SAVED };
}
