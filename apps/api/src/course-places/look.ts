import { permissionsOf, ROLES } from '@open-lms/contracts';
import {
  type CourseKey,
  coursesToTellManagersOf,
  coursesToTellOf,
  coursesWithFreePlaces,
  type CountedUpTo,
  countLearnersAgain,
  type Database,
  dropEndedRequests,
  fillFreePlaces,
  tellManagersOfRequests,
  learnersToCount,
  tellOfRequests,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

const EVERY_MS = 60 * 1000;
/** Who may say yes to a request, so who is told of it. */
const ANSWER = ROLES.filter((role) => permissionsOf([role]).includes('enrolments.manage'));

const PLACES = 'course requests not looked after, the next look tries again';
const COUNTED = 'learners not counted again, a later look tries again';

/** Each call gives the learners after those of the call before, and starts again at the end. */
export function learnersInTurn() {
  let upTo: CountedUpTo = null;
  return async (db: Database) => {
    const found = await learnersToCount(db, upTo);
    upTo = found.upTo;
    return found.courses;
  };
}

/**
 * One look at every open company: gives free places to who waits, tells direct managers or admins of
 * requests, and counts learners again whose groups or fields changed what is for them. One course's
 * trouble keeps nothing from the others.
 */
export async function lookAtPlaces(db: Database, log: Log, toCount = learnersInTurn()) {
  const counts = { succeeded: 0, failed: 0 };
  const attempt = async (msg: string, work: () => Promise<unknown>, about?: CourseKey) => {
    try {
      await work();
      counts.succeeded += 1;
    } catch (error) {
      counts.failed += 1;
      log({ level: 'error', msg, ...about, error: reasonOf(error) });
    }
  };
  const each = <K extends CourseKey>(
    msg: string,
    find: (from: Database) => Promise<K[]>,
    work: (key: K) => Promise<unknown>,
  ) =>
    attempt(msg, async () => {
      for (const key of await find(db)) {
        const { courseId, organisationId } = key;
        await attempt(msg, () => work(key), { courseId, organisationId });
      }
    });
  await attempt(PLACES, () => dropEndedRequests(db));
  await each(PLACES, coursesWithFreePlaces, (key) => fillFreePlaces(db, key));
  await each(PLACES, coursesToTellManagersOf, (key) => tellManagersOfRequests(db, key));
  await each(PLACES, coursesToTellOf, (key) => tellOfRequests(db, key, ANSWER));
  await each(COUNTED, toCount, (key) => countLearnersAgain(db, key));
  return counts;
}

/** Looks each minute. Safe on several API servers at once: each course is held while it is done. */
export function startCoursePlaces(db: Database, log: Log, everyMs = EVERY_MS) {
  const toCount = learnersInTurn();
  const work = () => lookAtPlaces(db, log, toCount);
  return jobSchedule({ db, name: 'course-places', log, work, everyMs });
}
