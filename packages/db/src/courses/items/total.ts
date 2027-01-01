import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { giveAfterSettling } from '../../enrolment-rules/after-course.js';
import { type Database } from '../../sign-in.js';
import { rowsOf } from '../raw.js';
import { OPEN_RENEWAL } from '../renewing.js';
import { heldBackByGrade } from './pass-grade.js';
import { isRequired } from './shown.js';

/**
 * Copies a first completion of the course's own row to the enrolment. An item's row never does:
 * `enrolments.completed_at` is the one thing that says a course is finished.
 *
 * One marked by hand keeps its date and is no first completion. It is written all the same: when
 * the mark is being taken back, this waits for that and then finds no date.
 */
export const FIRST_COMPLETION: SQL = sql`finished as (
  update enrolments set completed_at = coalesce(enrolments.completed_at, changed.completed_at)
  from changed
  where enrolments.id = changed.enrolment_id and changed.item_id is null
    and (enrolments.completed_at is null or enrolments.completed_reason is not null)
    and changed.completed_at is not null
  returning enrolments.id, enrolments.completed_reason is not null as is_marked
),
first_completion as (select id from finished where not is_marked)`;

/**
 * Whose course follows from the lessons still: a mark by hand says nothing about those, and who
 * renews their certificate does them again.
 */
const NOT_FINISHED: SQL = sql`(e.completed_at is null or e.completed_reason is not null
  or ${OPEN_RENEWAL})`;

/**
 * Locks an attempt, and before it the course's own row when it is an item's. Everything that
 * changes an item takes both in this order, so two items finished at once follow one another.
 */
export async function holdAttempt(tx: Transaction, attemptId: SQL): Promise<void> {
  await tx.execute(sql`select 1 from attempts
    where enrolment_id = (select a.enrolment_id from attempts a where a.id = ${attemptId})
      and (id = ${attemptId} or item_id is null)
    order by number
    for no key update`);
}

/** The course's own rows, moved on to what `total` holds: only up, and completed once. */
const MOVED_ON: SQL = sql`changed as (
  update attempts set
    progress = case when attempts.completed_at is null then t.progress
      else greatest(attempts.progress, t.progress) end,
    time_spent_seconds = greatest(attempts.time_spent_seconds, t.seconds),
    last_activity_at = greatest(attempts.last_activity_at, t.last_activity_at),
    completed_at = coalesce(attempts.completed_at, t.completed_at)
  from total t
  where attempts.enrolment_id = t.enrolment_id and attempts.item_id is null
    and attempts.number > 0
  returning attempts.id, attempts.enrolment_id, attempts.item_id, attempts.completed_at
)`;

/** Whom adding up finished: how many people, and the course's own attempt of one of them. */
interface Finished {
  people: number;
  attemptId: string | null;
}

/**
 * When an author's change finishes someone. Whoever lost the course before is finished after that,
 * also when they lost it after this change began and before it had its locks.
 */
const AFTER_LOSING_IT = sql`greatest(now(), d.removed_at + interval '1 microsecond')`;

/**
 * What `e` did in each lesson. One that was marked as completed by hand is done, whether or not they
 * ever opened it, and adds no time.
 */
const REACHED: SQL = sql`lateral (
  select item_id, coalesce(own.completed_at, m.marked_at) as completed_at,
    coalesce(own.progress, 0) as progress, coalesce(own.time_spent_seconds, 0) as time_spent_seconds,
    own.last_activity_at
  from (select * from attempts where enrolment_id = e.id and item_id is not null) own
  full join (select item_id, marked_at from lesson_marks
    where enrolment_id = e.id and set_aside_at is null) m
    using (item_id))`;

const ALL_DONE = sql`n."count" > 0 and d.finished = n."count"`;

// Written from what the items hold now, so the same call repairs a row that fell behind. A course
// once finished stays finished, and the time of an item taken out or hidden was still spent. With a
// pass grade the lessons alone finish nobody: `pass-grade.ts` says whom they do not.
async function addUp(
  db: Database,
  courseId: SQL,
  people: SQL,
  finishedAt = sql`now()`,
): Promise<Finished> {
  const [finished] = await rowsOf<Finished>(
    db,
    sql`
    with items as (
      select i.id from course_items i where i.course_id = ${courseId} and ${isRequired()}
    ),
    done as (
      select e.id as enrolment_id, e.removed_at,
        coalesce(sum(case when a.completed_at is not null then 1 else a.progress end)
          filter (where items.id is not null), 0) as shares,
        count(a.completed_at) filter (where items.id is not null) as finished,
        sum(a.time_spent_seconds) as seconds,
        max(a.last_activity_at) as last_activity_at
      from enrolments e
      join ${REACHED} a on true
      left join items on items.id = a.item_id
      where e.course_id = ${courseId} and ${people}
      group by e.id
    ),
    total as (
      select d.enrolment_id, d.seconds, d.last_activity_at,
        case when n."count" = 0 then 0 else least(1, d.shares / n."count") end as progress,
        case when ${ALL_DONE} and d.enrolment_id <> all(${await heldBackByGrade(db, courseId, people)})
          then ${finishedAt} end as completed_at
      from done d, (select count(*) as "count" from items) n
    ),
    ${MOVED_ON},
    ${FIRST_COMPLETION}
    select count(*)::int as "people", min(changed.id::text) as "attemptId"
    from first_completion f join changed on changed.enrolment_id = f.id`,
  );
  return finished;
}

/**
 * The course's own row, from its items. The caller holds that row, so it sees every other item.
 * Gives that row's id when this completed the course.
 */
export async function addUpEnrolment(
  tx: Database,
  enrolmentId: string,
): Promise<string | undefined> {
  const { attemptId } = await addUp(
    tx,
    sql`(select course_id from enrolments where id = ${enrolmentId})`,
    sql`e.id = ${enrolmentId}`,
  );
  return attemptId ?? undefined;
}

/**
 * After its items changed: works out again how far everyone is who has not finished the course, or
 * was only marked as finished, and finishes whoever has done all that is left. That includes people
 * whose enrolment was taken away: nothing is worked out when they come back. Those it finishes get
 * the courses that come after this one. The caller holds the enrolment rules lock and then the
 * course, in that order: a rule being applied takes the first and writes the same enrolments. Gives
 * how many people it finished.
 */
export async function settleCourse(tx: Transaction, courseId: string): Promise<number> {
  // Held before they are read: an item finished at this moment has then landed, or waits for this.
  await tx.execute(sql`select count(*) from (
    select 1 from attempts a join enrolments e on e.id = a.enrolment_id
    where e.course_id = ${courseId} and a.item_id is null and a.number > 0
      and ${NOT_FINISHED}
    order by a.id
    for no key update of a) held`);
  const { people } = await addUp(tx, sql`${courseId}::uuid`, NOT_FINISHED, AFTER_LOSING_IT);
  if (people > 0) {
    await giveAfterSettling(tx, courseId);
  }
  return people;
}
