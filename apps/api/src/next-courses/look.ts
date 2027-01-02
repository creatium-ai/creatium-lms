import { companiesOwedCourses, type Database, giveOwedCourses, type Look } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

const EVERY_MS = 60 * 1000;
/** One look in so many is over everyone: with a minute between them, one an hour. */
const EVERYONE_EACH = 60;

/** Gives one company what it is owed, or leaves it to another round. */
async function giveMissed(
  db: Database,
  log: Log,
  organisationId: string,
  look: Look,
): Promise<'given' | 'empty' | 'deferred' | 'failed'> {
  try {
    const result = await giveOwedCourses(db, organisationId, look);
    if (result.status !== 'applied') {
      return 'deferred';
    }
    // Another worker may already have given everything owed since the last look.
    if (result.given === 0) {
      return 'empty';
    }
    log({
      level: 'info',
      msg: 'missed next courses given',
      organisationId,
      given: result.given,
    });
    return 'given';
  } catch (error) {
    // One company's trouble must not keep the courses from the others.
    log({
      level: 'error',
      msg: 'missed next courses not given, the next look tries again',
      organisationId,
      error: reasonOf(error),
    });
    return 'failed';
  }
}

/**
 * Each call looks once for people who finished a course and were not given the next one. The first
 * look is over everyone and then one an hour, the others over the last day: someone can come to be
 * owed a course for one they finished long ago, as by coming back to it. A company that could not be
 * given its courses gets the look over everyone each time until it could, however long that takes.
 */
export function looksIn(db: Database, log: Log) {
  let untilEveryone = 0;
  let unfinished: ReadonlySet<string> = new Set();
  return async () => {
    const everywhere = untilEveryone === 0;
    const counts = { succeeded: 0, failed: 0 };
    try {
      const found = await companiesOwedCourses(db, { all: everywhere });
      const left = new Set<string>();
      for (const id of new Set([...unfinished, ...found])) {
        const all = everywhere || unfinished.has(id);
        const result = await giveMissed(db, log, id, { all });
        if (result === 'deferred' || result === 'failed') {
          left.add(id);
        }
        counts.failed += Number(result === 'failed');
        counts.succeeded += Number(result === 'given');
      }
      unfinished = left;
      untilEveryone = (everywhere ? EVERYONE_EACH : untilEveryone) - 1;
    } catch (error) {
      // Who was missed meanwhile is not known, and this may last longer than a day.
      untilEveryone = 0;
      counts.failed += 1;
      log({
        level: 'error',
        msg: 'people without their next course could not be looked for',
        error: reasonOf(error),
      });
    }
    return counts;
  };
}

/**
 * Looks each minute: the rules of a company were busy when someone finished, or the server stopped.
 * Safe on several API servers at once.
 */
export function startNextCourses(db: Database, log: Log, everyMs = EVERY_MS): () => void {
  const look = looksIn(db, log);
  return jobSchedule({ db, name: 'next-courses', log, work: look, everyMs });
}
