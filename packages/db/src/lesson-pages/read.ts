import { and, eq, inArray } from 'drizzle-orm';
import { lessonPages } from '../schema.js';
import { type Database } from '../sign-in.js';

export type LessonPageRow = Pick<typeof lessonPages.$inferSelect, 'id' | 'revision' | 'doc'>;

export const ofOrganisation = (organisationId: string, pageId: string) =>
  and(eq(lessonPages.id, pageId), eq(lessonPages.organisationId, organisationId));

/** Undefined for a page of another organisation too. */
export async function findPage(
  db: Database,
  organisationId: string,
  pageId: string,
): Promise<LessonPageRow | undefined> {
  const { id, revision, doc } = lessonPages;
  const [page] = await db
    .select({ id, revision, doc })
    .from(lessonPages)
    .where(ofOrganisation(organisationId, pageId));
  return page;
}

/** Whether each of these is a page of the organisation. */
export async function haveAllPages(
  db: Database,
  organisationId: string,
  pageIds: readonly string[],
): Promise<boolean> {
  const ids = [...new Set(pageIds)];
  return (
    ids.length === 0 ||
    ids.length ===
      (await db.$count(
        lessonPages,
        and(eq(lessonPages.organisationId, organisationId), inArray(lessonPages.id, ids)),
      ))
  );
}
