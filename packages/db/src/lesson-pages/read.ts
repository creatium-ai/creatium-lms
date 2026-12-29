import { and, eq, inArray } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { lessonPages } from '../schema.js';
import { type Database } from '../sign-in.js';
import { pageCanBeFound } from './findable.js';

export type LessonPageRow = Pick<typeof lessonPages.$inferSelect, 'id' | 'revision' | 'doc'>;

export const ofOrganisation = (organisationId: string, pageId: string) =>
  and(eq(lessonPages.id, pageId), eq(lessonPages.organisationId, organisationId), pageCanBeFound);

/** Keep a visible page from being swept without blocking a non-key edit. */
export async function holdPageKey(
  tx: Transaction,
  organisationId: string,
  pageId: string,
): Promise<boolean> {
  const [page] = await tx
    .select({ id: lessonPages.id })
    .from(lessonPages)
    .where(ofOrganisation(organisationId, pageId))
    .for('key share');
  return page !== undefined;
}

const theseOf = (organisationId: string, pageIds: readonly string[]) =>
  and(
    eq(lessonPages.organisationId, organisationId),
    inArray(lessonPages.id, [...pageIds]),
    pageCanBeFound,
  );

/** Undefined for a page of another organisation, or of a deleted course, too. */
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
    ids.length === 0 || ids.length === (await db.$count(lessonPages, theseOf(organisationId, ids)))
  );
}

/** The revision of each of these pages. One that is not the organisation's has no entry. */
export async function pageRevisions(
  db: Database,
  organisationId: string,
  pageIds: readonly string[],
): Promise<Map<string, number>> {
  if (pageIds.length === 0) {
    return new Map();
  }
  const { id, revision } = lessonPages;
  const pages = await db
    .select({ id, revision })
    .from(lessonPages)
    .where(theseOf(organisationId, pageIds));
  return new Map(pages.map((page) => [page.id, page.revision]));
}
