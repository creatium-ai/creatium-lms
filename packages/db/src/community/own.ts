import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';
import { type CommunityMe } from './names.js';
import { type HeldPost, holdPost, holdWriter } from './space.js';

/** A post or a reply of this person, held. Undefined for what somebody else wrote. */
async function holdMine(tx: Transaction, me: CommunityMe, id: string) {
  const writer = await holdWriter(tx, me);
  const held = writer && (await holdPost(tx, writer, id));
  return held?.authorId === me.id ? held : undefined;
}

export interface CommunityEdit {
  id: string;
  /** Only for a post. Left out, it stays. */
  title?: string;
  text: string;
  version: number;
}

/** Changes what the person wrote. `changed`: it is another text than the one they saw. */
export function editCommunityPost(
  db: Database,
  me: CommunityMe,
  { id, title: wanted, text, version }: CommunityEdit,
): Promise<'saved' | 'not_found' | 'changed'> {
  return db.transaction(async (tx) => {
    const held = await holdMine(tx, me, id);
    if (!held) {
      return 'not_found';
    }
    const title = held.title === null ? null : (wanted ?? held.title);
    // Asking for what is there already is a retry after a lost answer, whatever version it names.
    if (held.text === text && held.title === title) {
      return 'saved';
    }
    if (held.version !== version) {
      return 'changed';
    }
    // The time of the change itself: a report may have come in while this one waited for the post.
    await tx.execute(sql`update community_posts set title = ${title}::text, body = ${text},
      version = version + 1, edited_at = clock_timestamp()
      where organisation_id = ${me.organisationId} and id = ${held.id}`);
    return 'saved';
  });
}

/**
 * Empties what is held: the rows stay without a word in them, and the notices go. With a post go all
 * its replies, as nobody could find them any more. What is reported moves into its reports, where
 * only those who run the space find it, until one of them has dealt with it.
 */
export async function emptyHeld(
  tx: Transaction,
  organisationId: string,
  { id, postId }: HeldPost,
): Promise<void> {
  const own = sql`organisation_id = ${organisationId}`;
  const these = sql`${own} and (id = ${id} or parent_id = ${id})`;
  await tx.execute(sql`update community_reports r set kept_title = p.title, kept_body = p.body,
      kept_author_id = p.author_id, kept_with_post = p.id <> ${id}
    from community_posts p
    where r.organisation_id = ${organisationId} and r.post_id = p.id
      and p.organisation_id = r.organisation_id and (p.id = ${id} or p.parent_id = ${id})
      and p.deleted_at is null`);
  await tx.execute(sql`update community_posts
    set title = null, body = null, pinned_at = null, deleted_at = now()
    where ${these} and deleted_at is null`);
  if (id === postId) {
    await tx.execute(sql`delete from notifications where ${own} and community_post_id = ${id}`);
    return;
  }
  // The post goes back to where it was without this reply.
  await tx.execute(sql`update community_posts p set last_activity_at = coalesce(
      (select max(r.created_at) from community_posts r where r.parent_id = p.id
        and r.deleted_at is null), p.created_at)
    where p.organisation_id = ${organisationId} and p.id = ${postId}`);
}

/** Deletes what the person wrote. False when it is not theirs, or already gone. */
export function deleteCommunityPost(db: Database, me: CommunityMe, id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const held = await holdMine(tx, me, id);
    if (held) {
      await emptyHeld(tx, me.organisationId, held);
    }
    return Boolean(held);
  });
}
