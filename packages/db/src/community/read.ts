import { sql, type SQL } from 'drizzle-orm';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { hasText } from '../search-text.js';
import { type Database } from '../sign-in.js';
import { type CommunityCourse } from './courses.js';
import { authorOf, type CommunityAuthor, type CommunityMe, isMine, withAuthor } from './names.js';
import { inSpace, mayRead } from './space.js';

interface Page {
  limit: number;
  after?: { at: string; id: string };
}
export interface PostsAsked extends Page {
  /** The space of this course. Left out: the one of the whole company. */
  courseId?: string;
  /** What a person typed, looked for in the title, the text and the replies. */
  search?: string;
}
interface Head {
  id: string;
  title: string;
  author: CommunityAuthor;
  mine: boolean;
  at: string;
  replies: number;
  closed: boolean;
  pinned: boolean;
}
export interface CommunityPostRow extends Head {
  activeAt: string;
}

const head = (me: CommunityMe): SQL => sql`p.id::text as id, p.title, ${authorOf} as author,
  ${isMine(me)} as mine, ${timeText(sql`p.created_at`)} as at,
  (select count(*)::int from community_posts r where r.parent_id = p.id
    and r.organisation_id = p.organisation_id and r.deleted_at is null) as replies,
  p.closed_at is not null as closed, p.pinned_at is not null as pinned`;

/** A reply is found through its post: that is what opens. */
const found = (typed: string): SQL => sql`(${hasText(sql`p.title`, typed)}
  or ${hasText(sql`p.body`, typed)}
  or exists (select 1 from community_posts r where r.parent_id = p.id
    and r.organisation_id = p.organisation_id and r.deleted_at is null
    and ${hasText(sql`r.body`, typed)}))`;

const posts = (db: Database, me: CommunityMe, courseId: string | undefined, rest: SQL) =>
  rowsOf<CommunityPostRow>(
    db,
    sql`select ${head(me)}, ${timeText(sql`p.last_activity_at`)} as "activeAt"
      from community_posts p ${withAuthor}
      where ${mayRead(me)} and ${inSpace(courseId ?? null)} and p.parent_id is null ${rest}`,
  );

/** The newest activity first. Pinned posts are apart, except in a search, which finds them too. */
export function listCommunityPosts(
  db: Database,
  me: CommunityMe,
  { limit, after, search, courseId }: PostsAsked,
): Promise<CommunityPostRow[]> {
  const which = search === undefined ? sql`and p.pinned_at is null` : sql`and ${found(search)}`;
  const before = after
    ? sql`and (p.last_activity_at, p.id) < (${after.at}::timestamptz, ${after.id}::uuid)`
    : sql``;
  const order = sql`order by p.last_activity_at desc, p.id desc limit ${limit}`;
  return posts(db, me, courseId, sql`${which} ${before} ${order}`);
}

/** The one that was pinned last comes first. */
export const pinnedCommunityPosts = (
  db: Database,
  me: CommunityMe,
  courseId?: string,
): Promise<CommunityPostRow[]> =>
  posts(db, me, courseId, sql`and p.pinned_at is not null order by p.pinned_at desc, p.id`);

interface Written {
  text: string;
  edited: boolean;
  version: number;
}
export interface CommunityReplyRow extends Written {
  id: string;
  author: CommunityAuthor;
  mine: boolean;
  at: string;
}
export interface OpenCommunityPost extends Head, Written {
  /** The course whose space it is in. Null: the space of the company. */
  course: CommunityCourse | null;
  items: CommunityReplyRow[];
}

/** For a post that the reader may read: the course has to be there. */
const courseOf = sql`(select jsonb_build_object('id', c.id, 'title', c.title) from courses c
  where c.id = p.course_id and c.organisation_id = p.organisation_id and ${notDeletedIn('c')})`;
const written = sql`p.body as text, p.edited_at is not null as edited, p.version`;

/** One post, and a page of its replies with the oldest first. Undefined when it is not theirs. */
export async function readCommunityPost(
  db: Database,
  me: CommunityMe,
  { id, limit, after }: Page & { id: string },
): Promise<OpenCommunityPost | undefined> {
  const [post] = await rowsOf<Omit<OpenCommunityPost, 'items'>>(
    db,
    sql`select ${head(me)}, ${written}, ${courseOf} as course from community_posts p ${withAuthor}
      where p.id = ${id} and p.parent_id is null and ${mayRead(me)}`,
  );
  if (!(post as typeof post | undefined)) {
    return undefined;
  }
  const since = after
    ? sql`and (p.created_at, p.id) > (${after.at}::timestamptz, ${after.id}::uuid)`
    : sql``;
  const items = await rowsOf<CommunityReplyRow>(
    db,
    sql`select p.id::text as id, ${authorOf} as author, ${isMine(me)} as mine,
        ${timeText(sql`p.created_at`)} as at, ${written}
      from community_posts p ${withAuthor}
      where p.parent_id = ${id} and ${mayRead(me)} ${since}
      order by p.created_at, p.id limit ${limit}`,
  );
  return { ...post, items };
}
