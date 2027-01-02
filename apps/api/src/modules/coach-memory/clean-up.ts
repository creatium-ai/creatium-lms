import { forgetOldCoachNotes, type Database } from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { jobSchedule } from '../../jobs/track.js';

const EVERY_MS = 24 * 60 * 60 * 1000;

/** Deletes notes whose time is up. The log gets a count, and nothing about whose. */
export async function cleanCoachMemory(db: Database, log: Log) {
  try {
    const notes = await forgetOldCoachNotes(db);
    if (notes > 0) {
      log({ level: 'info', msg: 'old coach notes deleted', notes });
    }
    return { succeeded: notes, failed: 0 };
  } catch (err) {
    log({ level: 'error', msg: 'old coach notes not deleted', error: reasonOf(err) });
    return { succeeded: 0, failed: 1 };
  }
}

/** Now and then once a day, whatever the settings: the notes were promised to go. */
export function startMemoryCleanUp(db: Database, log: Log) {
  const work = () => cleanCoachMemory(db, log);
  return jobSchedule({ db, name: 'coach-notes', log, work, everyMs: EVERY_MS });
}
