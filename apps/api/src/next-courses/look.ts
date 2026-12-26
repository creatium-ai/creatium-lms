import { companiesOwedCourses, type Database, giveOwedCourses, type Look } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';

const EVERY_MS = 60 * 1000;

/** One company at a time, each in a transaction of its own. */
export async function giveMissed(db: Database, log: Log, look: Look): Promise<void> {
  for (const organisationId of await companiesOwedCourses(db, look)) {
    try {
      const given = await giveOwedCourses(db, organisationId, look);
      if (given > 0) {
        log({ level: 'info', msg: 'missed next courses given', organisationId, given });
      }
    } catch (error) {
      // One company's trouble must not keep the courses from the others.
      log({
        level: 'error',
        msg: 'missed next courses not given, the next look tries again',
        organisationId,
        error: reasonOf(error),
      });
    }
  }
}

/**
 * Looks each minute for people who finished a course and were not given the next one: the rules of
 * their company were busy then, or the server stopped. First over everyone, then over the last day.
 * Safe on several API servers at once.
 */
export function startNextCourses(db: Database, log: Log, everyMs = EVERY_MS): () => void {
  let running = false;
  let all = true;
  const look = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await giveMissed(db, log, { all });
      all = false;
    } catch (error) {
      log({
        level: 'error',
        msg: 'people without their next course could not be looked for',
        error: reasonOf(error),
      });
    } finally {
      running = false;
    }
  };
  void look();
  const timer = setInterval(() => void look(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
