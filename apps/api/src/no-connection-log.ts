import { type OnNoConnection } from '@open-lms/db';
import { reasonOf } from './errors.js';
import { type Log } from './http/request-context.js';

const EVERY_MS = 60_000;

/**
 * One warning a minute, however many requests and jobs go without a connection in it. `open` and
 * `waiting` tell a busy pool from a database that lets nobody in.
 */
export function noConnectionLog(log: Log): OnNoConnection {
  let quietUntil = -Infinity;
  let notLogged = 0;
  return (reason, use) => {
    if (Date.now() < quietUntil) {
      notLogged += 1;
      return;
    }
    const msg = 'no database connection for a request or job';
    log({ level: 'warn', msg, reason: reasonOf(reason), ...use, notLogged });
    quietUntil = Date.now() + EVERY_MS;
    notLogged = 0;
  };
}
