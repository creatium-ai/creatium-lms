import {
  listCourseLearners,
  type CourseLearnersRequest,
  type Database,
  type EnrolmentKey,
  type EnrolmentProgress,
  type Page,
  type UnitScope,
} from '@open-lms/db';
import { encodeCursor } from '../cursor.js';
import { iso, isoOrNull, noSuchCourse, toAttemptProgressOrNull } from '../routes/course-shapes.js';
import { withScores } from '../routes/reported-scores.js';

const toProgress = <T extends EnrolmentProgress>(item: T) => ({
  ...item,
  enrolledAt: iso(item.enrolledAt),
  removedAt: isoOrNull(item.removedAt),
  completedAt: isoOrNull(item.completedAt),
  dueAt: isoOrNull(item.dueAt),
  attempt: toAttemptProgressOrNull(item.attempt),
});

/** One page of enrolments as an answer has it, with what the content reported. */
export async function progressPage<T extends EnrolmentProgress>(
  db: Database,
  { organisationId }: UnitScope,
  { items, next }: Page<T, EnrolmentKey>,
) {
  const scored = await withScores(db, organisationId, items.map(toProgress));
  return { items: scored, nextCursor: encodeCursor(next) };
}

/** The learners of a course that the reader may see. The list and its file are both this. */
export async function learnersPage(db: Database, asked: CourseLearnersRequest) {
  const page = await listCourseLearners(db, asked);
  if (!page) {
    throw noSuchCourse();
  }
  const items = page.items.map((item) => ({
    ...item,
    ownDueAt: isoOrNull(item.ownDueAt),
    endsAt: isoOrNull(item.endsAt),
  }));
  return progressPage(db, asked.scope, { ...page, items });
}
