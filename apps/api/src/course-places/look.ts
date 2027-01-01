import { permissionsOf, ROLES } from '@open-lms/contracts';
import {
  type CourseKey,
  coursesToTellManagersOf,
  coursesToTellOf,
  coursesWithFreePlaces,
  type Database,
  dropEndedRequests,
  fillFreePlaces,
  tellManagersOfRequests,
  tellOfRequests,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

const EVERY_MS = 60 * 1000;
/** Who may say yes to a request, so who is told of it. */
const ANSWER = ROLES.filter((role) => permissionsOf([role]).includes('enrolments.manage'));

/**
 * One look at every open company: gives free places to who waits, and tells direct managers or
 * admins of requests.
 * One course's trouble keeps nothing from the others.
 */
export async function lookAtPlaces(db: Database, log: Log) {
  const counts = { succeeded: 0, failed: 0 };
  const attempt = async (work: () => Promise<unknown>, about: Partial<CourseKey> = {}) => {
    try {
      await work();
      counts.succeeded += 1;
    } catch (error) {
      counts.failed += 1;
      const msg = 'course requests not looked after, the next look tries again';
      log({ level: 'error', msg, ...about, error: reasonOf(error) });
    }
  };
  const each = async (
    find: (from: Database) => Promise<CourseKey[]>,
    work: (key: CourseKey) => Promise<unknown>,
  ) => {
    for (const key of await find(db)) {
      await attempt(() => work(key), key);
    }
  };
  await attempt(() => dropEndedRequests(db));
  await attempt(() => each(coursesWithFreePlaces, (key) => fillFreePlaces(db, key)));
  await attempt(() => each(coursesToTellManagersOf, (key) => tellManagersOfRequests(db, key)));
  await attempt(() => each(coursesToTellOf, (key) => tellOfRequests(db, key, ANSWER)));
  return counts;
}

/** Looks each minute. Safe on several API servers at once: each course is held while it is done. */
export const startCoursePlaces = (db: Database, log: Log, everyMs = EVERY_MS) =>
  jobSchedule({ db, name: 'course-places', log, work: () => lookAtPlaces(db, log), everyMs });
