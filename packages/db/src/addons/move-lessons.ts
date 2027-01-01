import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { type AnyPgColumn } from 'drizzle-orm/pg-core';
import { type Transaction } from '../audit.js';
import { type LtiToolRow } from '../lti/write-tool.js';
import { courseItems, courses, libraryItems } from '../schema.js';

type Tool = Pick<LtiToolRow, 'id' | 'organisationId' | 'targetLinkUri'>;

const ofTool = (
  table: Record<'organisationId' | 'ltiToolId', AnyPgColumn>,
  { id, organisationId }: Pick<Tool, 'id' | 'organisationId'>,
) => and(eq(table.organisationId, organisationId), eq(table.ltiToolId, id));

/** What opens at the tool's own address. What was chosen in the tool opens at the address it gave. */
const atItsAddress = (
  table: Record<'organisationId' | 'ltiToolId' | 'contentUrl' | 'ltiParams', AnyPgColumn>,
  tool: Tool,
) => and(ofTool(table, tool), eq(table.contentUrl, tool.targetLinkUri), isNull(table.ltiParams));

/**
 * Holds the courses and library items that open the tool. Called before the tool is held: a save of
 * one of them holds it first and the tool after, so the two would wait for each other.
 */
export async function holdWhatOpens(
  tx: Transaction,
  tool: Pick<Tool, 'id' | 'organisationId'>,
): Promise<void> {
  const withLesson = tx
    .select({ id: courseItems.courseId })
    .from(courseItems)
    .where(ofTool(courseItems, tool));
  await tx
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.organisationId, tool.organisationId),
        or(eq(courses.ltiToolId, tool.id), inArray(courses.id, withLesson)),
      ),
    )
    .orderBy(asc(courses.id))
    .for('no key update');
  await tx
    .select({ id: libraryItems.id })
    .from(libraryItems)
    .where(ofTool(libraryItems, tool))
    .orderBy(asc(libraryItems.id))
    .for('no key update');
}

/**
 * Each course, lesson and library item keeps the address it opens at, so those at the tool's own
 * one go with it. Also what is removed or put away, which can come back. `before` is the tool as it was.
 */
export async function moveLessons(
  tx: Transaction,
  before: Tool,
  contentUrl: string,
): Promise<void> {
  if (before.targetLinkUri === contentUrl) {
    return;
  }
  // A page of the course that is open would save the old address again. It is refused.
  const modulesRevision = sql`${courses.modulesRevision} + 1`;
  await tx
    .update(courses)
    .set({ contentUrl, modulesRevision })
    .where(atItsAddress(courses, before));
  const lessons = await tx
    .update(courseItems)
    .set({ contentUrl })
    .where(atItsAddress(courseItems, before))
    .returning({ courseId: courseItems.courseId });
  const ids = [...new Set(lessons.map(({ courseId }) => courseId))];
  await tx
    .update(courses)
    .set({ modulesRevision })
    .where(and(eq(courses.organisationId, before.organisationId), inArray(courses.id, ids)));
  await tx.update(libraryItems).set({ contentUrl }).where(atItsAddress(libraryItems, before));
}
