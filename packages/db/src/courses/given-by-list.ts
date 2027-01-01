import { sql, type SQL } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';
import { type PersonAndCourse } from './assign-file.js';
import { addedRecord } from './enrolment-records.js';
import { rowsOf, timeText } from './raw.js';

/** People and courses as rows, for a `with asked as (...)`. */
export const pairs = (asked: readonly PersonAndCourse[]): SQL => sql`
  select given."userId" as user_id, given."courseId" as course_id
  from jsonb_to_recordset(${JSON.stringify(asked)}::jsonb)
    as given ("userId" uuid, "courseId" uuid)`;

/** For each person of `asked` and each of their courses, whether a list was the last to give it. */
export const latestOf = (organisationId: string): SQL => sql`
  select distinct on (change.target_id, change.details ->> 'courseId')
    change.target_id as user_id, change.details ->> 'courseId' as course_id,
    change.action = 'enrolment.added' and change.details ->> 'givenBy' = 'list' as by_list
  from audit_events change
  where change.organisation_id = ${organisationId} and change.target_type = 'person'
    and change.action in ('enrolment.added', 'enrolment.removed')
    and change.target_id in (select user_id from asked)
  order by change.target_id, change.details ->> 'courseId',
    change.created_at desc, change.id desc`;

/**
 * Whether the record `ev` of an assignment only says that someone in the LMS keeps a course which a
 * list had given: the person had it all along.
 */
export const onlyKeeps = (ev: SQL): SQL => sql`(${ev}.details ->> 'givenBy' is distinct from 'list'
  and coalesce((
    select earlier.action = 'enrolment.added' and earlier.details ->> 'givenBy' = 'list'
    from audit_events earlier
    where earlier.organisation_id = ${ev}.organisation_id and earlier.target_type = 'person'
      and earlier.target_id = ${ev}.target_id
      and earlier.action in ('enrolment.added', 'enrolment.removed')
      and earlier.details ->> 'courseId' = ${ev}.details ->> 'courseId'
      and (earlier.created_at, earlier.id) < (${ev}.created_at, ${ev}.id)
    order by earlier.created_at desc, earlier.id desc limit 1), false))`;

type Given = PersonAndCourse & { dueAt: string | null };

/** Those of `asked` who have the course now, and only because a list gave it. */
export const givenByList = (
  db: Database | Transaction,
  organisationId: string,
  asked: readonly PersonAndCourse[],
): Promise<Given[]> =>
  rowsOf<Given>(
    db,
    sql`with asked as (${pairs(asked)}), latest as (${latestOf(organisationId)})
        select held.user_id::text as "userId", held.course_id::text as "courseId",
          ${timeText(sql`held.due_at`)} as "dueAt"
        from asked
        join enrolments held on held.user_id = asked.user_id and held.course_id = asked.course_id
          and held.organisation_id = ${organisationId}
          and held.by_hand and held.removed_at is null
        join latest on latest.user_id = asked.user_id
          and latest.course_id = asked.course_id::text and latest.by_list`,
  );

/**
 * For courses that someone in the LMS assigns to people who have them already. Nothing changes but
 * the record: a list that gave one of them can no longer take it away.
 */
export async function keepFromLists(
  tx: Transaction,
  actor: AuditActor,
  asked: readonly PersonAndCourse[],
): Promise<void> {
  const given = asked.length === 0 ? [] : await givenByList(tx, actor.organisationId, asked);
  if (given.length > 0) {
    const records = given.map(({ dueAt, ...one }) =>
      addedRecord({ ...one, dueAt: dueAt === null ? null : new Date(dueAt), endsAt: null }),
    );
    await recordAudit(tx, actor, records);
  }
}
