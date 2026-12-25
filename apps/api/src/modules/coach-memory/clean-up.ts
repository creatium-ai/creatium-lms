import { forgetOldCoachNotes, type Database } from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';

const EVERY_MS = 24 * 60 * 60 * 1000;

/** Deletes notes whose time is up. The log gets a count, and nothing about whose. */
export async function cleanCoachMemory(db: Database, log: Log): Promise<void> {
  try {
    const notes = await forgetOldCoachNotes(db);
    if (notes > 0) {
      log({ level: 'info', msg: 'old coach notes deleted', notes });
    }
  } catch (err) {
    log({ level: 'error', msg: 'old coach notes not deleted', error: reasonOf(err) });
  }
}

/** Now and then once a day, whatever the settings: the notes were promised to go. */
export function startMemoryCleanUp(db: Database, log: Log): void {
  void cleanCoachMemory(db, log);
  setInterval(() => void cleanCoachMemory(db, log), EVERY_MS).unref();
}
