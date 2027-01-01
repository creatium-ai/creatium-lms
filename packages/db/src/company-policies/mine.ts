import { and, asc, eq, gt, gte, isNull, or, sql, type SQL } from 'drizzle-orm';
import { MoveFinishingError, requireNoMoveFinishing } from '../company-access.js';
import { hasText } from '../search-text.js';
import { companyPolicies, companyPolicyAcceptances } from '../schema.js';
import { type Database } from '../sign-in.js';
import { contentOf, hasAccepted, WORDS } from './read.js';
import { type MyPolicyRow, type OpenPolicyRow } from './types.js';

const p = companyPolicies;

/** Whose policies. Both come from who is signed in, never from what was sent. */
export interface PolicyReader {
  organisationId: string;
  userId: string;
}

/** What people read now: no draft, and nothing that is no longer used. */
const published = (organisationId: string) =>
  and(eq(p.organisationId, organisationId), gt(p.version, 0), isNull(p.stoppedAt));

/** Nothing can be saved while a move finishes, so nobody may have to accept anything then. */
async function canSave(db: Database, organisationId: string): Promise<boolean> {
  try {
    await requireNoMoveFinishing(db, organisationId);
    return true;
  } catch (err) {
    if (err instanceof MoveFinishingError) {
      return false;
    }
    throw err;
  }
}

/** The next policy this person has to accept, and how many there are with it. */
export async function openCompanyPolicy(
  db: Database,
  { organisationId, userId }: PolicyReader,
): Promise<{ policy: OpenPolicyRow | null; left: number }> {
  const [next] = await db
    .select({
      id: p.id,
      title: p.title,
      version: p.version,
      ...WORDS,
      left: sql<number>`count(*) over ()::int`,
    })
    .from(p)
    .where(
      and(
        published(organisationId),
        eq(p.mustAccept, true),
        sql`not ${hasAccepted(sql`${userId}::uuid`)}`,
      ),
    )
    .orderBy(asc(p.createdAt), asc(p.id))
    .limit(1);
  if (!next || !(await canSave(db, organisationId))) {
    return { policy: null, left: 0 };
  }
  const { body, url, doc, left, ...policy } = next;
  return { policy: { ...policy, content: contentOf({ body, url, doc }) }, left };
}

/**
 * Keeps that this person accepted this version. Doing it twice keeps the first time. `changed`:
 * there are newer words, which the person has not read.
 */
export async function acceptCompanyPolicy(
  db: Database,
  { organisationId, userId }: PolicyReader,
  { policyId, version }: { policyId: string; version: number },
): Promise<'accepted' | 'changed' | 'not_found'> {
  const [now] = await db
    .select({ version: p.version })
    .from(p)
    .where(and(published(organisationId), eq(p.id, policyId)));
  if (!now) {
    return 'not_found';
  }
  if (now.version !== version) {
    return 'changed';
  }
  await db
    .insert(companyPolicyAcceptances)
    .values({ organisationId, userId, policyId, version })
    .onConflictDoNothing();
  return 'accepted';
}

/** A paragraph or heading of the page with these words. A word can be bold in part, so a line is put together first. */
const pageHas = (search: string): SQL => sql`exists (
  select 1 from jsonb_path_query(${p.doc},
    'strict $.** ? (@.type == "paragraph" || @.type == "heading")', '{}', true) as line
  where ${hasText(
    sql`(select string_agg(coalesce(part ->> 'text', ' '), '' order by place)
      from jsonb_array_elements(line -> 'content') with ordinality as parts(part, place))`,
    search,
  )})`;

/**
 * Every published policy, or those with these words, with the last version this person accepted,
 * when that still counts.
 */
export async function listMyPolicies(
  db: Database,
  { organisationId, userId }: PolicyReader,
  search?: string,
): Promise<MyPolicyRow[]> {
  const a = companyPolicyAcceptances;
  const rows = await db
    .selectDistinctOn([p.createdAt, p.id], {
      id: p.id,
      title: p.title,
      url: p.url,
      version: p.version,
      acceptedAt: a.acceptedAt,
      acceptedVersion: a.version,
    })
    .from(p)
    .leftJoin(
      a,
      and(
        eq(a.policyId, p.id),
        eq(a.userId, userId),
        eq(a.organisationId, organisationId),
        gte(a.version, p.acceptFrom),
      ),
    )
    .where(
      and(
        published(organisationId),
        search === undefined
          ? undefined
          : or(hasText(p.title, search), hasText(p.body, search), pageHas(search)),
      ),
    )
    .orderBy(asc(p.createdAt), asc(p.id), sql`${a.version} desc nulls last`);
  return rows;
}

/** The words of one published policy. Nothing for a draft. */
export async function readMyPolicy(
  db: Database,
  organisationId: string,
  id: string,
): Promise<Omit<OpenPolicyRow, 'id'> | undefined> {
  const [row] = await db
    .select({ title: p.title, version: p.version, ...WORDS })
    .from(p)
    .where(and(published(organisationId), eq(p.id, id)));
  if (!row) {
    return undefined;
  }
  const { body, url, doc, ...policy } = row;
  return { ...policy, content: contentOf({ body, url, doc }) };
}
