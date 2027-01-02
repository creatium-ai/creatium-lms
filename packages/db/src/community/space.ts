import { and, eq, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { users } from '../schema.js';
import { rolesOf } from '../people/read.js';
import { inOpenCourse } from './courses.js';
import { type CommunityMe } from './names.js';
import { getCommunitySettings } from './settings.js';

/** What one person can do, so that nobody is flooded. */
export const COMMUNITY_LIMITS = { inMinute: 5, inDay: 100, postsInDay: 20, reportsInDay: 20 };

/** Whether `p` is in a space that the person can open, also when it is deleted. */
const inReach = (me: CommunityMe): SQL =>
  sql`p.organisation_id = ${me.organisationId}
    and (p.course_id is null or ${inOpenCourse(me)})
    and exists (select 1 from community_settings s
      where s.organisation_id = p.organisation_id and s.enabled)`;

/**
 * The one rule for who reads and writes `p`, a post or a reply, while the company has Community:
 * everybody in the space of the company, and in the space of a course its people and those who run
 * courses. Every read and every change asks it.
 */
export const mayRead = (me: CommunityMe): SQL => sql`${inReach(me)} and p.deleted_at is null`;

/**
 * The same with what was deleted while it was reported, and only until somebody has dealt with it.
 * For nobody but those who run the space.
 */
export const mayReadReported = (me: CommunityMe): SQL =>
  sql`${inReach(me)} and (p.deleted_at is null or exists (select 1 from community_reports kept
    where kept.organisation_id = p.organisation_id and kept.post_id = p.id))`;

/** The posts `p` of one space: of a course, or of the whole company. */
export const inSpace = (courseId: string | null): SQL =>
  sql`p.course_id is not distinct from ${courseId}::uuid`;

/**
 * Puts what one person writes in a row, so two at once can't both pass a limit, and waits for
 * whoever turns Community off. Answers the writer as they are now, with the roles they still have.
 * Undefined for somebody who may not write anything here any more.
 */
export async function holdWriter(
  tx: Transaction,
  writer: CommunityMe,
): Promise<CommunityMe | undefined> {
  const { organisationId, id } = writer;
  const [me] = await tx
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), eq(users.id, id)))
    .for('no key update');
  await holdOpenCompany(tx, organisationId, 'share');
  const { enabled } = await getCommunitySettings(tx, organisationId, 'share');
  if (!enabled || (me as typeof me | undefined)?.status !== 'active') {
    return undefined;
  }
  const runsCourses =
    writer.runsCourses === true && (await courseRunners(tx, writer, [id])).length > 0;
  return { ...writer, runsCourses };
}

/** Which of these people may manage courses now. */
export async function courseRunners(
  tx: Transaction,
  { organisationId, courseRule }: CommunityMe,
  ids: string[],
): Promise<string[]> {
  const held = await rolesOf(tx, organisationId, ids);
  return ids.filter((id) => courseRule?.mayAct((held.get(id) ?? []).map(({ role }) => role)));
}

/** Something somebody wrote, held until the end of the change. */
export interface HeldPost {
  id: string;
  /** The post itself, or the one it is a reply to. */
  postId: string;
  /** The course whose space it is in. Null: the space of the company. */
  courseId: string | null;
  authorId: string | null;
  title: string | null;
  /** Null when it is deleted, which only those who look at reports can hold. */
  text: string | null;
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
  rule = mayRead,
): Promise<HeldPost | undefined> {
  const own = sql`organisation_id = ${me.organisationId}`;
  await tx.execute(sql`select id from community_posts where ${own} and id = (
    select coalesce(parent_id, id) from community_posts where ${own} and id = ${id})
    for no key update`);
  const [held] = await rowsOf<HeldPost>(
    tx,
    sql`select p.id::text as id, coalesce(p.parent_id, p.id)::text as "postId",
        p.course_id::text as "courseId", p.author_id::text as "authorId", p.title, p.body as text, p.version,
        p.closed_at is not null as closed, p.pinned_at is not null as pinned
      from community_posts p where p.id = ${id} and ${rule(me)}`,
  );
  return held as typeof held | undefined;
}
