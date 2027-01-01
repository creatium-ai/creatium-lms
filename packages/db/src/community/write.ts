import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { communityCourse } from './courses.js';
import { type CommunityMe } from './names.js';
import { tellOfReply } from './notice.js';
import { COMMUNITY_LIMITS, holdPost, holdWriter } from './space.js';

export interface NewCommunityPost {
  /** Made by the writer. */
  id: string;
  title: string;
  text: string;
  /** The course whose space it goes in. Left out: the one of the whole company. */
  courseId?: string;
}
export interface NewCommunityReply {
  id: string;
  postId: string;
  text: string;
}
/** `used_id`: something else was written under this id. `closed`: nobody can reply any more. */
export type CommunityWriteResult = 'written' | 'not_found' | 'limit' | 'used_id' | 'closed';

interface Row {
  id: string;
  title: string | null;
  text: string;
  postId: string | null;
  courseId: string | null;
}

/** Whether the same words are there under this id: they were sent again after a lost answer. */
async function writtenBefore(
  tx: Transaction,
  me: CommunityMe,
  { id, title, text, postId, courseId }: Row,
): Promise<'written' | 'used_id' | undefined> {
  const [found] = await rowsOf<{ same: boolean }>(
    tx,
    sql`select organisation_id = ${me.organisationId} and author_id is not distinct from ${me.id}
        and parent_id is not distinct from ${postId}::uuid
        and course_id is not distinct from ${courseId}::uuid
        and title is not distinct from ${title}::text and body is not distinct from ${text} as same
      from community_posts where id = ${id}`,
  );
  if (!(found as typeof found | undefined)) {
    return undefined;
  }
  return found.same ? 'written' : 'used_id';
}

/** What was deleted counts as well: deleting something never makes room for more. */
async function overLimit(tx: Transaction, me: CommunityMe, isPost: boolean): Promise<boolean> {
  const { inMinute, inDay, postsInDay } = COMMUNITY_LIMITS;
  const [count] = await rowsOf<{ over: boolean }>(
    tx,
    sql`select count(*) >= ${inDay}
        or count(*) filter (where created_at > now() - interval '1 minute') >= ${inMinute}
        or (${isPost}::boolean and count(*) filter (where parent_id is null) >= ${postsInDay})
        as over
      from community_posts where organisation_id = ${me.organisationId} and author_id = ${me.id}
        and created_at > now() - interval '1 day'`,
  );
  return count.over;
}

/** The time comes after the locks, so the replies of a post are in the order they came. */
const insert = (tx: Transaction, me: CommunityMe, { id, title, text, postId, courseId }: Row) =>
  tx.execute(sql`with moment as (select clock_timestamp() as at)
    insert into community_posts (id, organisation_id, course_id, parent_id, author_id, title,
      body, created_at, last_activity_at)
    select ${id}::uuid, ${me.organisationId}::uuid, ${courseId}::uuid, ${postId}::uuid, ${me.id}::uuid,
      ${title}::text, ${text}, at, at from moment`);

export function createCommunityPost(
  db: Database,
  me: CommunityMe,
  { id, title, text, courseId }: NewCommunityPost,
): Promise<CommunityWriteResult> {
  return db.transaction(async (tx): Promise<CommunityWriteResult> => {
    const writer = await holdWriter(tx, me);
    if (!writer || (courseId && !(await communityCourse(tx, writer, courseId)))) {
      return 'not_found';
    }
    const row = { id, title, text, postId: null, courseId: courseId ?? null };
    const before = await writtenBefore(tx, me, row);
    if (before) {
      return before;
    }
    if (await overLimit(tx, me, true)) {
      return 'limit';
    }
    await insert(tx, me, row);
    return 'written';
  });
}

export function createCommunityReply(
  db: Database,
  me: CommunityMe,
  { id, postId, text }: NewCommunityReply,
): Promise<CommunityWriteResult> {
  return db.transaction(async (tx): Promise<CommunityWriteResult> => {
    const writer = await holdWriter(tx, me);
    const post = writer && (await holdPost(tx, writer, postId));
    // A reply to a reply is not one: there is one level.
    if (!post || post.postId !== post.id) {
      return 'not_found';
    }
    const row = { id, title: null, text, postId: post.id, courseId: post.courseId };
    const before = await writtenBefore(tx, me, row);
    if (before) {
      return before;
    }
    if (post.closed) {
      return 'closed';
    }
    if (await overLimit(tx, me, false)) {
      return 'limit';
    }
    await insert(tx, me, row);
    await tx.execute(sql`update community_posts set last_activity_at = greatest(last_activity_at,
        (select created_at from community_posts where id = ${id}))
      where organisation_id = ${me.organisationId} and id = ${post.id}`);
    await tellOfReply(tx, me, post);
    return 'written';
  });
}
