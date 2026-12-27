import {
  type Database,
  type FinishedCourse,
  type GivenAfter,
  giveCoursesAfter,
  type LearningEvent,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { logLearned, write } from '../learning/log-events.js';

/** Gives a person what comes after a course they finished. */
export type GiveNext = (finished: FinishedCourse) => Promise<GivenAfter>;

export const giveNextIn =
  (db: Database): GiveNext =>
  (finished) =>
    giveCoursesAfter(db, finished);

async function giveNext(log: Log, finished: FinishedCourse, give: GiveNext): Promise<void> {
  try {
    const result = await give(finished);
    if (result.status === 'applied' && result.given > 0) {
      write(log, 'info', 'next courses given', { ...finished, given: result.given });
    }
  } catch (error) {
    write(log, 'error', 'next courses not given, the next look tries again', {
      ...finished,
      error: reasonOf(error),
    });
  }
}

/**
 * What follows on learning once it is saved: its lines in the log, and the courses that come after
 * one that was completed. It never fails, because the completion it follows on stands: whatever is
 * missed here, `startNextCourses` finds.
 */
export async function afterLearning(
  log: Log,
  events: readonly LearningEvent[] = [],
  give: GiveNext,
): Promise<void> {
  logLearned(log, events);
  for (const { type, organisationId, userId, courseId } of events) {
    if (type === 'course_completed') {
      await giveNext(log, { organisationId, userId, courseId }, give);
    }
  }
}
