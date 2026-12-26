import { companiesOwedCourses, type Database, giveOwedCourses, type Look } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';

const EVERY_MS = 60 * 1000;
/** One look in so many is over everyone: with a minute between them, one an hour. */
const EVERYONE_EACH = 60;

/** Gives one company what it is owed. False when its rules were busy, it is closed or it failed. */
async function giveMissed(
  db: Database,
  log: Log,
  organisationId: string,
  look: Look,
): Promise<boolean> {
  try {
    const result = await giveOwedCourses(db, organisationId, look);
    if (result.status === 'applied' && result.given > 0) {
      log({
        level: 'info',
        msg: 'missed next courses given',
        organisationId,
        given: result.given,
      });
    }
    return result.status === 'applied';
  } catch (error) {
    // One company's trouble must not keep the courses from the others.
    log({
      level: 'error',
      msg: 'missed next courses not given, the next look tries again',
      organisationId,
      error: reasonOf(error),
    });
    return false;
  }
}

/**
 * Each call looks once for people who finished a course and were not given the next one. The first
 * look is over everyone and then one an hour, the others over the last day: someone can come to be
 * owed a course for one they finished long ago, as by coming back to it. A company that could not be
 * given its courses gets the look over everyone each time until it could, however long that takes.
 */
export function looksIn(db: Database, log: Log): () => Promise<void> {
  let untilEveryone = 0;
  let unfinished: ReadonlySet<string> = new Set();
  return async () => {
    const everywhere = untilEveryone === 0;
    try {
      const found = await companiesOwedCourses(db, { all: everywhere });
      const left = new Set<string>();
      for (const id of new Set([...unfinished, ...found])) {
        const all = everywhere || unfinished.has(id);
        if (!(await giveMissed(db, log, id, { all }))) {
          left.add(id);
        }
      }
      unfinished = left;
      untilEveryone = (everywhere ? EVERYONE_EACH : untilEveryone) - 1;
    } catch (error) {
      // Who was missed meanwhile is not known, and this may last longer than a day.
      untilEveryone = 0;
      log({
        level: 'error',
        msg: 'people without their next course could not be looked for',
        error: reasonOf(error),
      });
    }
  };
}

/**
 * Looks each minute: the rules of a company were busy when someone finished, or the server stopped.
 * Safe on several API servers at once.
 */
export function startNextCourses(db: Database, log: Log, everyMs = EVERY_MS): () => void {
  const look = looksIn(db, log);
  let running = false;
  const tick = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await look();
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
