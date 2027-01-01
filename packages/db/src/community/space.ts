import { and, eq, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { users } from '../schema.js';
import { type CommunityMe } from './names.js';
import { getCommunitySettings } from './settings.js';

/** What one person can do, so that nobody is flooded. */
export const COMMUNITY_LIMITS = { inMinute: 5, inDay: 100, postsInDay: 20, reportsInDay: 20 };

/**
 * The one rule for who reads and writes `p`, a post or a reply: everybody of the company, while
 * the company has Community. Every read and every change asks it.
 */
export const mayRead = ({ organisationId }: CommunityMe): SQL =>
  sql`p.organisation_id = ${organisationId} and p.deleted_at is null and p.course_id is null
    and exists (select 1 from community_settings s
      where s.organisation_id = p.organisation_id and s.enabled)`;

/**
 * Puts what one person writes in a row, so two at once can't both pass a limit, and waits for
 * whoever turns Community off. False for somebody who may not write anything here any more.
 */
export async function holdWriter(
  tx: Transaction,
  { organisationId, id }: CommunityMe,
): Promise<boolean> {
  const [me] = await tx
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), eq(users.id, id)))
    .for('no key update');
  await holdOpenCompany(tx, organisationId, 'share');
  const { enabled } = await getCommunitySettings(tx, organisationId, 'share');
  return enabled && (me as typeof me | undefined)?.status === 'active';
}

/** Something somebody wrote, held until the end of the change. */
export interface HeldPost {
  id: string;
  /** The post itself, or the one it is a reply to. */
  postId: string;
  authorId: string | null;
  title: string | null;
  text: string;
  version: number;
  closed: boolean;
  pinned: boolean;
}

/**
 * Holds a whole post with its replies, whichever of them is asked for, and reads that one after:
 * so a new reply, an edit and a deletion of one post come one after the other.
 */
export async function holdPost(
  tx: Transaction,
  me: CommunityMe,
  id: string,
): Promise<HeldPost | undefined> {
  const own = sql`organisation_id = ${me.organisationId}`;
  await tx.execute(sql`select id from community_posts where ${own} and id = (
    select coalesce(parent_id, id) from community_posts where ${own} and id = ${id})
    for no key update`);
  const [held] = await rowsOf<HeldPost>(
    tx,
    sql`select p.id::text as id, coalesce(p.parent_id, p.id)::text as "postId",
        p.author_id::text as "authorId", p.title, p.body as text, p.version,
        p.closed_at is not null as closed, p.pinned_at is not null as pinned
      from community_posts p where p.id = ${id} and ${mayRead(me)}`,
  );
  return held as typeof held | undefined;
}
