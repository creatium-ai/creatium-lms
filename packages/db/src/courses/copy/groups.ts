import { eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courseGroups } from '../../schema.js';
import { type CourseRow } from '../content-values.js';

/** The names of its groups, so they can be filled again. Nobody in them comes along. */
export async function copyGroups(tx: Transaction, from: CourseRow, to: CourseRow): Promise<void> {
  const groups = await tx
    .select({ name: courseGroups.name })
    .from(courseGroups)
    .where(eq(courseGroups.courseId, from.id));
  if (groups.length > 0) {
    const { id: courseId, organisationId } = to;
    await tx
      .insert(courseGroups)
      .values(groups.map(({ name }) => ({ name, courseId, organisationId })));
  }
}
