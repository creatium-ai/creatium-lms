import { type CourseKey, type Database, fillFreePlaces } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';

/**
 * After somebody lost a course: who waited longest gets the place. It never fails, because the
 * change it follows on stands: whatever is missed here, `startCoursePlaces` finds.
 */
export async function placeMayBeFree(db: Database, log: Log, key: CourseKey): Promise<void> {
  try {
    await fillFreePlaces(db, key);
  } catch (error) {
    const msg = 'free places not given, the next look tries again';
    log({ level: 'error', msg, ...key, error: reasonOf(error) });
  }
}
