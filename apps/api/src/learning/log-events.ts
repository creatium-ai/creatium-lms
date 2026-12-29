import { type LearningEvent, type PublishResult } from '@open-lms/db';
import { type Log } from '../http/request-context.js';

const MESSAGES: Record<LearningEvent['type'], string> = {
  attempt_started: 'attempt started',
  video_replaced: 'attempt moved to another video',
  lesson_completed: 'lesson completed',
  course_completed: 'course completed',
};

// What it tells of is saved by now, so a line that cannot be written must not fail the request.
export function write(log: Log, level: 'info' | 'error', msg: string, ids: object): void {
  try {
    log({ level, msg, ...ids });
  } catch {
    // There is nowhere left to say so.
  }
}

/** One line for each thing that happened, after it was saved. */
export function logLearned(log: Log, events: readonly LearningEvent[] = []): void {
  for (const { type, ...ids } of events) {
    write(log, 'info', MESSAGES[type], ids);
  }
}

/** One line for everyone whom a change of the course's lessons finished, and none for nobody. */
export function logFinished(
  log: Log,
  organisationId: string,
  courseId: string,
  people: number | undefined,
): void {
  if (people) {
    write(log, 'info', 'course completed for people', { organisationId, courseId, people });
  }
}

/** The same for publishing, which adds up again how far everyone is. */
export function logPublished(log: Log, result: PublishResult): void {
  if (result.status === 'updated') {
    const { course, finished } = result;
    logFinished(log, course.organisationId, course.id, finished);
  }
}
