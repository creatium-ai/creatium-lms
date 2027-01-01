import { sql, type SQL } from 'drizzle-orm';
import { courses, enrolments } from '../schema.js';
import { stillOpen } from './access.js';
import { type CountedAs } from './counted-as.js';

/** Whether enrolment `e` has a renewal that is not finished. */
export const OPEN_RENEWAL: SQL = sql`exists (select 1 from course_renewals renewal
  where renewal.enrolment_id = e.id and renewal.finished_at is null)`;

/**
 * Whether the person is taking the course again to renew their certificate. They completed it all
 * the same, on the day of the first time. Not while the course cannot be opened: unpublished, or
 * their access has ended. For a read of `enrolments` with `courses`.
 */
export const renewing = sql<boolean>`(${enrolments.completedAt} is not null
  and ${courses.published} and ${stillOpen(sql`${enrolments}`)} and exists (select 1 from course_renewals renewal
    where renewal.enrolment_id = ${enrolments.id} and renewal.finished_at is null))`;

/** Only a renewal makes a completed course count as one to do. */
export const isRenewing = (completedAt: Date | null, as: CountedAs): boolean =>
  completedAt !== null && as === 'in_progress';

interface CourseState {
  state: 'not_started' | 'in_progress' | 'completed';
  renewing?: true;
}

/** How a course stands for the person who takes it. */
export function stateOf(completedAt: Date | null, as: CountedAs, hasBegun: boolean): CourseState {
  if (isRenewing(completedAt, as)) {
    return { state: 'in_progress', renewing: true };
  }
  if (completedAt) {
    return { state: 'completed' };
  }
  return { state: hasBegun ? 'in_progress' : 'not_started' };
}
