import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { giveAfterSettling } from '../../enrolment-rules/after-course.js';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { rowsOf } from '../raw.js';
import { OPEN_RENEWAL } from '../renewing.js';
import { isMeantFor, rulesOn } from './for-people.js';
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
export const NOT_FINISHED: SQL = sql`(e.completed_at is null or e.completed_reason is not null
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

/** The required items, and who each is for. Both rules null: it is for everyone. */
const requiredOf = (courseId: SQL): SQL => sql`
  select i.id, ${rulesOn(sql`i`)} as rules
  from course_items i where i.course_id = ${courseId} and ${isRequired()}`;

/** Those for some people only, together where the rules are the same: each is asked about once. */
const LIMITED = sql`
  select rules, count(*) as lessons, array_agg(id) as ids from items
  where rules <> array[null, null]::jsonb[] group by rules`;

/**
 * How many of them are for the learner of `d`, as `isForThem` says: meant for them, or started. This
 * is asked for every learner, so it reads only the limited ones and never the enrolment again.
 */
const COUNT_FOR_THEM = sql`(select count(*) from items where rules = array[null, null]::jsonb[])
  + case when exists (select 1 from limited) then (
    select coalesce(sum(case when ${isMeantFor(sql`l.rules`, sql`d`)} then l.lessons else (
      select count(*) from unnest(d.begun) own(id) where own.id = any(l.ids)
    ) end), 0) from limited l) else 0 end`;

// Looked up, and not joined: without figures Postgres expects one lesson, and compared every attempt
// of every learner with each of them.
const COUNTS = sql`a.item_id in (select id from items)`;
const IS_LIMITED = sql`a.item_id in (select unnest(ids) from limited)`;

/**
 * How far these learners are by what the items hold now: `total`, with one row for each. Worked out
 * before anything is joined to it. Postgres expects the rules to cost so much that next to them every
 * way to join looks the same, and it then compared each learner with every other.
 */
const totalOf = (courseId: SQL, people: SQL, finishedAt: SQL): SQL => sql`
  items as materialized (${requiredOf(courseId)}),
  limited as materialized (${LIMITED}),
  done as (
    select e.id, e.user_id, e.organisation_id, e.removed_at,
      coalesce(sum(case when a.completed_at is not null then 1 else a.progress end)
        filter (where ${COUNTS}), 0) as shares,
      count(a.completed_at) filter (where ${COUNTS}) as finished,
      array_agg(a.item_id) filter (where ${IS_LIMITED}) as begun,
      sum(a.time_spent_seconds) as seconds,
      max(a.last_activity_at) as last_activity_at
    from enrolments e
    join attempts a on a.enrolment_id = e.id and a.item_id is not null
    where e.course_id = ${courseId} and ${people}
    group by e.id
  ),
  total as materialized (
    select d.id as enrolment_id, d.seconds, d.last_activity_at,
      case when n."count" = 0 then 0 else least(1, d.shares / n."count") end as progress,
      case when n."count" > 0 and d.finished = n."count" then ${finishedAt} end
        as completed_at
    from done d cross join lateral (select ${COUNT_FOR_THEM} as "count" offset 0) n
  )`;

// Written from what the items hold now, so the same call repairs a row that fell behind. A course
// once finished stays finished, and the time of an item taken out or hidden was still spent. What is
// for other people is not waited for.
async function addUp(
  db: Database,
  courseId: SQL,
  people: SQL,
  finishedAt = sql`now()`,
): Promise<Finished> {
  const [finished] = await rowsOf<Finished>(
    db,
    sql`
    with ${totalOf(courseId, people, finishedAt)},
    ${MOVED_ON},
    ${FIRST_COMPLETION}
    select count(*)::int as "people", min(changed.id::text) as "attemptId"
    from first_completion f join changed on changed.enrolment_id = f.id`,
  );
  return finished;
}

const among = (enrolmentIds: readonly string[]): SQL =>
  sql`e.id = any(${sql.param([...enrolmentIds])}::uuid[])`;

/** Smaller than any step that a learner can make. */
const SAME = 1e-6;

/** Whose course says something else than its items, as after they joined or left a group. */
export async function countedOtherwise(
  db: Database,
  courseId: string,
  enrolmentIds: readonly string[],
): Promise<string[]> {
  const found = await rowsOf<{ id: string }>(
    db,
    sql`with ${totalOf(sql`${courseId}::uuid`, among(enrolmentIds), sql`now()`)}
      select own.enrolment_id::text as "id"
      from attempts own join total t on t.enrolment_id = own.enrolment_id
      where own.item_id is null and own.number > 0 and own.completed_at is null
        and (t.completed_at is not null or abs(own.progress - t.progress) > ${SAME}::float8)`,
  );
  return found.map(({ id }) => id);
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
export const settleCourse = (tx: Transaction, courseId: string): Promise<number> =>
  settle(tx, courseId, NOT_FINISHED);

/** The same for some of its learners, if they still have the course. The caller holds what `settleCourse` asks for. */
export const settleLearners = (
  tx: Transaction,
  courseId: string,
  enrolmentIds: readonly string[],
): Promise<number> =>
  settle(
    tx,
    courseId,
    sql`e.removed_at is null and ${stillOpen()} and ${NOT_FINISHED} and ${among(enrolmentIds)}`,
  );

async function settle(tx: Transaction, courseId: string, people: SQL): Promise<number> {
  // Held before they are read: an item finished at this moment has then landed, or waits for this.
  await tx.execute(sql`select count(*) from (
    select 1 from attempts a join enrolments e on e.id = a.enrolment_id
    where e.course_id = ${courseId} and a.item_id is null and a.number > 0
      and ${people}
    order by a.id
    for no key update of a) held`);
  const finished = await addUp(tx, sql`${courseId}::uuid`, people, AFTER_LOSING_IT);
  if (finished.people > 0) {
    await giveAfterSettling(tx, courseId);
  }
  return finished.people;
}
