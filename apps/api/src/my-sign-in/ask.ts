import { CHANGE_CUT_OFF } from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { signInServerDown } from '../invites/refusals.js';
import { AccountsFault } from '../sign-in-accounts/fault.js';

const SERVER_FAILED = 500;

/** The sign-in server may have done what was asked: it sent no answer, or failed on the way. */
const isCutOff = (err: unknown): boolean =>
  err instanceof AccountsFault &&
  (err.reason === 'timeout' ||
    err.reason === 'unreachable' ||
    (err.step !== 'token' && (err.status ?? 0) >= SERVER_FAILED));

const changeCutOff = (): ApiError =>
  new ApiError('auth_unavailable', 'Sign-in is not available right now. Try again shortly.', [
    { path: CHANGE_CUT_OFF, message: 'The change was cut off. It may have been made.' },
  ]);

async function answered<T>(log: Log, isChange: boolean, job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    const cutOff = isChange && isCutOff(err);
    const reason = err instanceof Error ? err.message : 'unknown';
    log({ level: 'warn', msg: 'own sign-in: the sign-in server failed', reason, cutOff });
    throw cutOff ? changeCutOff() : signInServerDown();
  }
}

/** What the sign-in server said stays in its own log line, by ids and never by what was typed. */
export const ask = <T>(log: Log, job: () => Promise<T>): Promise<T> => answered(log, false, job);

/** The same for a change. Its answer says when the change may have been made all the same. */
export const askToChange = (log: Log, job: () => Promise<void>): Promise<void> =>
  answered(log, true, job);
