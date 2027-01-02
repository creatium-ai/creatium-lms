import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isOpen } from '../courses/items/opening.js';
import { isShown } from '../courses/items/shown.js';
import { type Database } from '../sign-in.js';

/** A launch lives this long: the learner's browser goes through it within seconds. */
export const LAUNCH_LIFETIME_SECONDS = 300;
// Spent and expired launches are kept a day for anyone tracing one, then pruned.
const KEEP_SECONDS = 86_400;

/** Rows of a hand-written statement, in a transaction or not. */
export async function rowsIn<Row>(db: Database | Transaction, query: SQL): Promise<Row[]> {
  const result = (await db.execute(query)) as unknown as { rows: Row[] };
  return result.rows;
}

export interface NewLaunch {
  organisationId: string;
  userId: string;
  courseId: string;
  /** The lesson that opens the tool. Left out when the whole course is the tool. */
  itemId?: string;
  attemptId: string;
  toolId: string;
  /** SHA-256 of the start secret the learner's browser posts. */
  startHash: string;
}

export interface OpenedLaunch {
  launchId: string;
  subject: string;
  lineItemId: string;
}

export async function subjectOf(
  tx: Transaction,
  launch: Pick<NewLaunch, 'organisationId' | 'toolId' | 'userId'>,
): Promise<string> {
  await tx.execute(sql`insert into lti_subjects (tool_id, user_id, organisation_id)
    values (${launch.toolId}, ${launch.userId}, ${launch.organisationId})
    on conflict (tool_id, user_id) do nothing`);
  const [row] = await rowsIn<{ subject: string }>(
    tx,
    sql`select subject::text as "subject" from lti_subjects
        where tool_id = ${launch.toolId} and user_id = ${launch.userId} and organisation_id = ${launch.organisationId}`,
  );
  return row.subject;
}

// A lesson's score column names no course, so it is never taken for the course's own.
async function lineItemOf(tx: Transaction, launch: NewLaunch): Promise<string> {
  const { organisationId, toolId, courseId, itemId } = launch;
  const of = itemId ? sql`item_id` : sql`course_id`;
  const id = itemId ?? courseId;
  await tx.execute(sql`insert into lti_line_items (organisation_id, tool_id, ${of})
    values (${organisationId}, ${toolId}, ${id})
    on conflict (tool_id, ${of}) do nothing`);
  const [row] = await rowsIn<{ id: string }>(
    tx,
    sql`select id::text as "id" from lti_line_items where tool_id = ${toolId} and ${of} = ${id}`,
  );
  return row.id;
}

/** Records a launch the course launch allowed, with the tool's id for the person and a line item. */
export function openLtiLaunch(db: Database, launch: NewLaunch): Promise<OpenedLaunch> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`delete from lti_launches where expires_at < now() - make_interval(secs => ${KEEP_SECONDS})
          and exists (select 1 from organisations o where o.id = lti_launches.organisation_id and o.closed_at is null)`,
    );
    const subject = await subjectOf(tx, launch);
    const lineItemId = await lineItemOf(tx, launch);
    const [row] = await rowsIn<{ id: string }>(
      tx,
      sql`insert into lti_launches
            (organisation_id, tool_id, user_id, course_id, item_id, attempt_id, start_hash,
             expires_at)
          values (${launch.organisationId}, ${launch.toolId}, ${launch.userId}, ${launch.courseId},
            ${launch.itemId ?? null}, ${launch.attemptId}, ${launch.startHash},
            now() + make_interval(secs => ${LAUNCH_LIFETIME_SECONDS}))
          returning id::text as "id"`,
    );
    return { launchId: row.id, subject, lineItemId };
  });
}

export interface StartedLaunch {
  launchId: string;
  toolId: string;
  organisationId: string;
  subject: string;
  courseId: string;
  /** Null when the whole course is the tool. */
  itemId: string | null;
  /** The address of the course or lesson, kept with the launch so that a later edit cannot change this one. */
  targetLinkUri: string | null;
}

/** Spends the start secret once, before the launch expires, and ties the launch to a browser. */
export async function spendLtiStart(
  db: Database,
  launchId: string,
  startHash: string,
  bindHash: string,
): Promise<StartedLaunch | undefined> {
  const [row] = await rowsIn<StartedLaunch>(
    db,
    sql`update lti_launches l set started_at = now(), bind_hash = ${bindHash},
          target_link_uri = case when l.item_id is null then c.content_url else (
            select i.content_url from course_items i
            join enrolments e on e.course_id = i.course_id and e.user_id = l.user_id
            where i.id = l.item_id and i.lti_tool_id = l.tool_id
              and ${isShown()} and ${isOpen()}) end
        from lti_subjects s, courses c
        where l.id = ${launchId}
          and exists (select 1 from organisations o where o.id = l.organisation_id and o.closed_at is null)
          and l.start_hash = ${startHash}
          and l.started_at is null and l.expires_at > now()
          and s.tool_id = l.tool_id and s.user_id = l.user_id
          and c.id = l.course_id
        returning l.id::text as "launchId", l.tool_id::text as "toolId",
          l.organisation_id::text as "organisationId", s.subject::text as "subject",
          l.course_id::text as "courseId", l.item_id::text as "itemId",
          l.target_link_uri as "targetLinkUri"`,
  );
  return row;
}
