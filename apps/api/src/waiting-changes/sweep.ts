import { type Database, sweepWaitingChanges as removeOld } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';

/** Removes the changes that are kept no longer. */
export async function sweepWaitingChanges(db: Database, log: Log): Promise<void> {
  try {
    const changes = await removeOld(db);
    if (changes > 0) {
      log({ level: 'info', msg: 'old course changes removed', changes });
    }
  } catch (err) {
    log({ level: 'error', msg: 'course change sweep failed', error: reasonOf(err) });
  }
}
