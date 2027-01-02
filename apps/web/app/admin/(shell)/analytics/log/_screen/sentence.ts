import type { LearningLogEvent, LearningLogKind, Permission } from '@open-lms/contracts';
import { reportPath } from '../../../courses/_list/areas';
import { PEOPLE_PATH } from '../../../people/_list/list-state';

/** One step as a sentence: who, did what, to which lesson, in which course. */
export interface LogRow {
  id: string;
  /** UTC, as the log keeps it. */
  at: string;
  who: string;
  /** Null when this reader may not open the person's page. */
  whoHref: string | null;
  did: string;
  /** The lesson. Null for the course as a whole. */
  lesson: string | null;
  course: string;
  courseHref: string;
}

const DID: Readonly<Record<LearningLogKind, string>> = {
  started: 'started',
  continued: 'came back to',
  lesson_completed: 'completed',
  course_completed: 'completed the course',
};

export const learnerName = ({ displayName, email }: LearningLogEvent['person']): string =>
  displayName ?? email ?? '';

/** What someone did, in plain words, with the way to the person and to the course's report. */
export function toLogRow(event: LearningLogEvent, permissions: readonly Permission[]): LogRow {
  const { id, at, kind, person, course, lesson } = event;
  return {
    id,
    at,
    who: learnerName(person),
    whoHref: permissions.includes('people.read') ? `${PEOPLE_PATH}/${person.id}` : null,
    did: DID[kind],
    lesson: lesson?.title ?? null,
    course: course.title,
    courseHref: reportPath(course),
  };
}
