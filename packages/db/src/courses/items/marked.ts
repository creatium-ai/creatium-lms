import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

/**
 * Whether somebody marked this lesson as completed by hand for this enrollment, and the mark still
 * counts: one that a renewal of the certificate set aside does not.
 */
export const markedLesson = (enrolmentId: SQLWrapper, itemId: SQLWrapper): SQL<boolean> =>
  sql<boolean>`exists (select 1 from lesson_marks lm
    where lm.enrolment_id = ${enrolmentId} and lm.item_id = ${itemId}
      and lm.set_aside_at is null)`;
