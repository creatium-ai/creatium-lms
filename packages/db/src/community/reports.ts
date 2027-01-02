import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { communityReports } from '../schema.js';
import { type Database } from '../sign-in.js';
import { authorOf, type CommunityAuthor, type CommunityMe, withAuthor } from './names.js';
import { COMMUNITY_LIMITS, holdPost, holdWriter, inSpace, mayReadReported } from './space.js';

const SHOWN = 50;

async function overLimit(tx: Transaction, me: CommunityMe): Promise<boolean> {
  const count = await tx.$count(
    communityReports,
    and(
      eq(communityReports.organisationId, me.organisationId),
      eq(communityReports.reporterId, me.id),
      sql`${communityReports.createdAt} > now() - interval '1 day'`,
    ),
  );
  return count >= COMMUNITY_LIMITS.reportsInDay;
}

/** Tells the admins about a post or a reply of somebody else. Telling twice is told once. */
export function reportCommunityPost(
  db: Database,
  me: CommunityMe,
  id: string,
): Promise<'reported' | 'not_found' | 'limit'> {
  return db.transaction(async (tx) => {
    const reporter = await holdWriter(tx, me);
    const held = reporter && (await holdPost(tx, reporter, id));
    if (!held || held.authorId === me.id) {
      return 'not_found';
    }
    const row = { organisationId: me.organisationId, postId: held.id, reporterId: me.id };
    const told = and(eq(communityReports.postId, held.id), eq(communityReports.reporterId, me.id));
    if ((await tx.$count(communityReports, told)) > 0) {
      return 'reported';
    }
    if (await overLimit(tx, me)) {
      return 'limit';
    }
    await tx.insert(communityReports).values(row);
    return 'reported';
  });
}

export interface CommunityReportRow {
  id: string;
  postId: string;
  /** Null for a reply whose post is deleted. */
  title: string | null;
  text: string;
  isReply: boolean;
  author: CommunityAuthor;
  people: number;
  /** Nobody else can read it any more: its writer deleted it, or it went with the post. */
  deleted: 'by_writer' | 'with_post' | null;
  /** It was changed after the first report, so somebody reported other words. */
  edited: boolean;
  at: string;
}

/**
 * What was reported in one space and still waits, with the oldest first, also when it was deleted
 * since. Nobody finds a report about something they wrote themselves: it is for the other admins.
 */
export const listCommunityReports = (
  db: Database,
  me: CommunityMe,
  courseId: string | null = null,
): Promise<CommunityReportRow[]> =>
  rowsOf<CommunityReportRow>(
    db,
    sql`select p.id::text as id, post.id::text as "postId",
        coalesce(post.title, told.title) as title, coalesce(p.body, told.body) as text,
        p.parent_id is not null as "isReply", ${authorOf} as author, told.people,
        case told.with_post when true then 'with_post' when false then 'by_writer' end as deleted,
        coalesce(p.edited_at > told.at, false) as edited,
        ${timeText(sql`told.at`)} as at
      from community_posts p ${withAuthor}
      join community_posts post on post.id = coalesce(p.parent_id, p.id)
        and post.organisation_id = p.organisation_id
      join (select post_id, count(*)::int as people, min(created_at) as at,
          min(kept_title) as title, min(kept_body) as body, bool_or(kept_with_post) as with_post
        from community_reports
        where organisation_id = ${me.organisationId} group by post_id) told on told.post_id = p.id
      where ${mayReadReported(me)} and ${inSpace(courseId)} and p.author_id is distinct from ${me.id}
      order by told.at, p.id limit ${SHOWN}`,
  );
