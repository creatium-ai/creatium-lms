import { and, desc, eq, gte, isNull, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isHeldOpen } from '../company-access.js';
import { lessonPages, lessonPageVersions, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { pageCanBeFound, VERSIONS_SINCE as cutoff } from './findable.js';
import { ofOrganisation } from './read.js';

const LIMIT = 50;
const { id, pageId, writtenAt, keptAt, authorId, doc } = lessonPageVersions;
const recent = gte(keptAt, cutoff);

/** Count from when the page was replaced, so even a long unchanged page can be brought back. */
async function prune(tx: Transaction, scope: SQL) {
  await tx.execute(sql`delete from lesson_page_versions where id in (
    select id from (
      select id, kept_at, row_number() over (partition by page_id order by kept_at desc, written_at desc, id desc) as place
      from lesson_page_versions where kept_at is not null and ${scope}
    ) ranked where kept_at < ${cutoff} or place > ${LIMIT})`);
}

export const pruneVersions = (tx: Transaction, page: string) => prune(tx, eq(pageId, page));

/**
 * Each company is held open while its versions go, so a move counts what stays. Those of a page
 * nobody can find go with that page: their pictures must not look unused before.
 */
export async function sweepVersions(db: Database): Promise<void> {
  const { organisationId } = lessonPageVersions;
  const companies = await db.selectDistinct({ organisationId }).from(lessonPageVersions);
  for (const company of companies) {
    await db.transaction(async (tx) => {
      if (await isHeldOpen(tx, company.organisationId)) {
        const found = sql`${pageId} in (select id from lesson_pages where ${pageCanBeFound})`;
        await prune(tx, sql`${eq(organisationId, company.organisationId)} and ${found}`);
      }
    });
  }
}

export async function startVersion(
  tx: Transaction,
  organisationId: string,
  pageId: string,
  authorId: string | null,
) {
  await tx
    .insert(lessonPageVersions)
    .values({ organisationId, pageId, authorId, writtenAt: sql`now()` });
}

/** The page is locked. Its last save supplies the words and time, even for a page from before history. */
export async function finishVersion(tx: Transaction, page: string) {
  await tx.execute(sql`insert into lesson_page_versions (organisation_id, page_id, written_at)
    select organisation_id, id, updated_at from lesson_pages where id = ${page}
    on conflict (page_id) where kept_at is null do nothing`);
  await tx.execute(sql`update lesson_page_versions v
    set doc = p.doc, picture_ids = p.picture_ids, written_at = p.updated_at, kept_at = now()
    from lesson_pages p where v.page_id = p.id and p.id = ${page} and v.kept_at is null`);
}

export async function beforeSave(
  tx: Transaction,
  organisationId: string,
  page: string,
  writer: string | null,
  restoring: boolean,
) {
  if (!restoring && writer) {
    const [same] = await tx
      .select({ id })
      .from(lessonPageVersions)
      .where(
        and(
          eq(pageId, page),
          isNull(keptAt),
          eq(authorId, writer),
          sql`${writtenAt} > now() - interval '30 minutes'`,
        ),
      );
    if (same) {
      return;
    }
  }
  await finishVersion(tx, page);
  await pruneVersions(tx, page);
  await startVersion(tx, organisationId, page, writer);
}

/** A visible page with no earlier versions has an empty list. */
export async function pageVersions(db: Database, organisationId: string, page: string) {
  const rows = await db
    .select({ id, writtenAt, authorName: users.displayName })
    .from(lessonPages)
    .leftJoin(lessonPageVersions, and(eq(pageId, lessonPages.id), recent))
    .leftJoin(users, and(eq(users.id, authorId), eq(users.organisationId, organisationId)))
    .where(ofOrganisation(organisationId, page))
    .orderBy(desc(writtenAt), desc(id))
    .limit(LIMIT);
  if (!rows.length) {
    return undefined;
  }
  return rows.flatMap(({ id, writtenAt, authorName }) =>
    id && writtenAt ? [{ id, writtenAt: writtenAt.toISOString(), authorName }] : [],
  );
}

export async function findPageVersion(
  db: Database,
  organisationId: string,
  page: string,
  versionId: string,
) {
  const [row] = await db
    .select({ doc })
    .from(lessonPageVersions)
    .innerJoin(lessonPages, eq(lessonPages.id, pageId))
    .where(and(ofOrganisation(organisationId, page), eq(id, versionId), recent));
  return row?.doc ?? undefined;
}
