import { and, asc, count, eq, inArray, isNull, not, or, sql } from 'drizzle-orm';
import { type AnyPgColumn } from 'drizzle-orm/pg-core';
import { type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { type LtiToolRow } from '../lti/write-tool.js';
import { courseItems, courses, libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';

type Tool = Pick<LtiToolRow, 'id' | 'organisationId' | 'targetLinkUri'>;

const ofTool = (
  table: Record<'organisationId' | 'ltiToolId', AnyPgColumn>,
  { id, organisationId }: Pick<Tool, 'id' | 'organisationId'>,
) => and(eq(table.organisationId, organisationId), eq(table.ltiToolId, id));

type Opens = Record<'organisationId' | 'ltiToolId' | 'contentUrl' | 'ltiParams', AnyPgColumn>;

/**
 * What opens at the tool's own address. What was chosen in the tool is only there when the tool
 * gave no address with it. An older choice does not say so, and stays.
 */
const atItsAddress = (table: Opens, tool: Tool) => {
  const own = JSON.stringify({ toolId: tool.id, url: tool.targetLinkUri, toolAddress: true });
  return and(
    ofTool(table, tool),
    eq(table.contentUrl, tool.targetLinkUri),
    or(isNull(table.ltiParams), sql`${table.ltiParams}::jsonb @> ${own}::jsonb`),
  );
};

/** The address is also in what was chosen, whose values are only sent when the two are the same. */
const movedTo = (table: Opens, contentUrl: string) => ({
  contentUrl,
  ltiParams: sql`jsonb_set(${table.ltiParams}::jsonb, '{url}', to_jsonb(${contentUrl}::text))::text`,
});

/** How many lessons, courses and library items stay where they are when the tool moves. */
export async function countStaying(db: Database | Transaction, tool: Tool): Promise<number> {
  const stays = (table: Opens) => and(ofTool(table, tool), not(atItsAddress(table, tool)!));
  const counted = { n: count() };
  const [[whole], [lessons], [items]] = await Promise.all([
    db
      .select(counted)
      .from(courses)
      .where(and(stays(courses), notDeleted)),
    db
      .select(counted)
      .from(courseItems)
      .innerJoin(courses, eq(courses.id, courseItems.courseId))
      .where(and(stays(courseItems), isNull(courseItems.removedAt), notDeleted)),
    db.select(counted).from(libraryItems).where(stays(libraryItems)),
  ]);
  return whole.n + lessons.n + items.n;
}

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
    .set({ ...movedTo(courses, contentUrl), modulesRevision })
    .where(atItsAddress(courses, before));
  const lessons = await tx
    .update(courseItems)
    .set(movedTo(courseItems, contentUrl))
    .where(atItsAddress(courseItems, before))
    .returning({ courseId: courseItems.courseId });
  const ids = [...new Set(lessons.map(({ courseId }) => courseId))];
  await tx
    .update(courses)
    .set({ modulesRevision })
    .where(and(eq(courses.organisationId, before.organisationId), inArray(courses.id, ids)));
  await tx
    .update(libraryItems)
    .set({ ...movedTo(libraryItems, contentUrl), updatedAt: sql`now()` })
    .where(atItsAddress(libraryItems, before));
}
