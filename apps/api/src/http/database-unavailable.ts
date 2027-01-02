import { faultOf, hadNoConnection } from '@open-lms/db';
import { ApiError } from '../errors.js';

const QUERY_CANCELED = '57014';
// It does not say that nothing was saved: an earlier step of the same request may have been.
const BUSY = 'The LMS is busy right now. Try again shortly.';
const RETRY_AFTER_MS = 5000;

/** What to answer when the database did not do the work in time, or could not be reached. */
export function databaseUnavailable(err: unknown): ApiError | undefined {
  if (hadNoConnection(err)) {
    // Without a cause it is not logged for each request. The pool already warns of it.
    return new ApiError('database_unavailable', BUSY, undefined, { retryAfterMs: RETRY_AFTER_MS });
  }
  if (faultOf(err).code === QUERY_CANCELED) {
    const options = { cause: err, retryAfterMs: RETRY_AFTER_MS };
    return new ApiError('database_unavailable', BUSY, undefined, options);
  }
  return undefined;
}
