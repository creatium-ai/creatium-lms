import { and, asc, eq, isNull, or } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { attempts, courseItems, lessonMarks } from '../../schema.js';
import { type EnrolmentRow } from '../enrolments.js';

export type LessonMarkRow = typeof lessonMarks.$inferSelect;
type Attempt = typeof attempts.$inferSelect;
const HOLD = 'no key update';

/**
 * A lesson of the course as the staff see it, so also one that is hidden: a mark on it waits until
 * learners see the lesson again. The course is held, so it is not taken out meanwhile.
 */
export async function findLesson(
  tx: Transaction,
  { courseId, itemId }: { courseId: string; itemId: string },
) {
  const [item] = await tx
    .select({ id: courseItems.id, title: courseItems.title })
    .from(courseItems)
    .where(
      and(
        eq(courseItems.id, itemId),
        eq(courseItems.courseId, courseId),
        isNull(courseItems.removedAt),
      ),
    );
  return item as typeof item | undefined;
}

/** How far the course is stands in its own attempt, which nobody may have begun yet in this round. */
export const beginCourse = (tx: Transaction, { organisationId, id: enrolmentId }: EnrolmentRow) =>
  tx.insert(attempts).values({ organisationId, enrolmentId }).onConflictDoNothing();

/**
 * Holds the attempt at the course and then the one at the lesson, in the order of every writer, and
 * gives the second. What was being saved has landed by then, or waits for this.
 */
export async function holdLesson(
  tx: Transaction,
  enrolmentId: string,
  itemId: string,
): Promise<Attempt | undefined> {
  const rows = await tx
    .select()
    .from(attempts)
    .where(
      and(
        eq(attempts.enrolmentId, enrolmentId),
        or(isNull(attempts.itemId), eq(attempts.itemId, itemId)),
      ),
    )
    .orderBy(asc(attempts.number))
    .for(HOLD);
  return rows.find((row) => row.itemId !== null);
}

/** The mark that counts, not one that a renewal of the certificate set aside. */
export const markOf = async (tx: Transaction, enrolmentId: string, itemId: string) => {
  const [mark] = await tx
    .select()
    .from(lessonMarks)
    .where(
      and(
        eq(lessonMarks.enrolmentId, enrolmentId),
        eq(lessonMarks.itemId, itemId),
        isNull(lessonMarks.setAsideAt),
      ),
    );
  return mark as LessonMarkRow | undefined;
};
