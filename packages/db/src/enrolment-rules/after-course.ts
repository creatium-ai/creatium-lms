import { and, eq, sql, type SQL } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { enrolmentRules } from '../schema.js';
import { type Database } from '../sign-in.js';

interface Owed {
  userId: string;
  courseId: string;
}

/**
 * Who has finished a course that gives another one, and is not given it yet or has no start of its
 * due date. The people are those who finished, as in the view "enrolment_rule_matches",
 * without the deactivated, whom an apply leaves out: they would be found again each time.
 */
const owed = (what: SQL, where: SQL): SQL => sql`select distinct ${what}
  from enrolment_rules r
  join enrolments e on e.organisation_id = r.organisation_id and e.course_id = r.after_course_id
  join users u on u.id = e.user_id and u.status <> 'deactivated'
  where r.kind = 'course' and not r.on_enrolled and e.completed_at is not null
    and (e.removed_at is null or e.completed_at <= e.removed_at)
    and (
      not exists (select 1 from enrolments given
        where given.user_id = e.user_id and given.course_id = r.course_id
          and given.removed_at is null)
      or (coalesce(r.due_at::text, r.due_days::text) is not null
        and not exists (select 1 from enrolment_rule_coverage c
          where c.rule_id = r.id and c.user_id = e.user_id and c.ended_at is null))
    )
    and ${where}`;

const PEOPLE = sql`e.user_id::text as "userId", r.course_id::text as "courseId"`;

/** `all`: whenever they finished. Otherwise only those of the last day, which an index finds. */
export interface Look {
  all: boolean;
}

const lately = ({ all }: Look): SQL =>
  all ? sql`true` : sql`e.completed_at > now() - interval '1 day'`;

/** Applies the rules of these courses to these people. Gives how many courses were given. */
async function apply(
  tx: Transaction,
  organisationId: string,
  people: string[],
  courses: string[],
): Promise<number> {
  const [{ given }] = await rowsOf<{ given: number }>(
    tx,
    sql`select enrolled + restored as "given" from enrolment_rules_apply(${organisationId},
      ${sql.param(people)}::uuid[], ${sql.param(courses)}::uuid[])`,
  );
  return given;
}

async function applyOwed(tx: Transaction, organisationId: string, where: SQL): Promise<number> {
  const found = await rowsOf<Owed>(
    tx,
    owed(PEOPLE, sql`r.organisation_id = ${organisationId} and ${where}`),
  );
  if (found.length === 0) {
    return 0;
  }
  const people = [...new Set(found.map(({ userId }) => userId))];
  const courses = [...new Set(found.map(({ courseId }) => courseId))];
  return apply(tx, organisationId, people, courses);
}

/** Someone else holds the company or its rules, or it is closed. Either way nothing was given. */
type NotHeld = 'busy' | 'closed';

async function isClosed(tx: Transaction, organisationId: string): Promise<boolean> {
  const open = await rowsOf(
    tx,
    sql`select 1 from organisations where id = ${organisationId} and closed_at is null`,
  );
  return open.length === 0;
}

/**
 * Holds an open company and the lock of its rules, or says at once why not: nobody who finishes a
 * course, and no second server, waits here. Closing the company waits for the holder.
 */
async function holdIfFree(tx: Transaction, organisationId: string): Promise<'held' | NotHeld> {
  const open = await rowsOf(
    tx,
    sql`select 1 from organisations where id = ${organisationId} and closed_at is null
      for share skip locked`,
  );
  if (open.length === 0) {
    return (await isClosed(tx, organisationId)) ? 'closed' : 'busy';
  }
  // A company that came from another LMS has rules and no such row yet. Asked first, because an
  // insert that finds the row waits for whoever is changing it.
  await tx.execute(sql`insert into enrolment_rule_versions (organisation_id, version)
    select ${organisationId}, 1 where not exists (
      select 1 from enrolment_rule_versions where organisation_id = ${organisationId})
    on conflict do nothing`);
  const free = await rowsOf(
    tx,
    sql`select 1 from enrolment_rule_versions where organisation_id = ${organisationId}
      for update skip locked`,
  );
  return free.length > 0 ? 'held' : 'busy';
}

export interface FinishedCourse {
  organisationId: string;
  userId: string;
  courseId: string;
}

/** `busy`: the company's rules were being applied. A later look gives what is left out here. */
export type GivenOwed = { status: 'applied'; given: number } | { status: NotHeld };
export type GivenAfter = GivenOwed | { status: 'no_rule' };

async function coursesAfter(
  db: Database | Transaction,
  { organisationId, courseId }: FinishedCourse,
): Promise<string[]> {
  const next = await db
    .select({ courseId: enrolmentRules.courseId })
    .from(enrolmentRules)
    .where(
      and(
        eq(enrolmentRules.afterCourseId, courseId),
        eq(enrolmentRules.onEnrolled, false),
        eq(enrolmentRules.organisationId, organisationId),
      ),
    );
  return next.map((rule) => rule.courseId);
}

/** Gives a person the courses that come after one they have just finished, once that is saved. */
export async function giveCoursesAfter(
  db: Database,
  finished: FinishedCourse,
): Promise<GivenAfter> {
  const { organisationId, userId } = finished;
  const courses = await coursesAfter(db, finished);
  if (courses.length === 0) {
    return { status: 'no_rule' };
  }
  return db.transaction(async (tx) => {
    const hold = await holdIfFree(tx, organisationId);
    return hold === 'held'
      ? { status: 'applied', given: await apply(tx, organisationId, [userId], courses) }
      : { status: hold };
  });
}

/**
 * After a completion that was marked by hand, in the same step: the look of every minute never
 * finds a day long ago. The caller holds the lock of the rules. Tells how many courses were given.
 */
export async function giveAfterMarking(tx: Transaction, marked: FinishedCourse): Promise<number> {
  const courses = await coursesAfter(tx, marked);
  return courses.length === 0 ? 0 : apply(tx, marked.organisationId, [marked.userId], courses);
}

/**
 * After a completion that was marked by hand is taken back, in the same step. A course stays with
 * whoever finished it, so one that nothing gives any more goes now, and so do those that came after
 * it. The caller holds the lock of the rules.
 */
export async function applyAfterTakingBack(tx: Transaction, back: FinishedCourse): Promise<void> {
  const courses = [back.courseId, ...(await coursesAfter(tx, back))];
  await apply(tx, back.organisationId, [back.userId], courses);
}

/** After an author's change finished people. The caller holds the lock of the rules. */
export async function giveAfterSettling(tx: Transaction, courseId: string): Promise<void> {
  const [rule] = await tx
    .select({ organisationId: enrolmentRules.organisationId })
    .from(enrolmentRules)
    .where(eq(enrolmentRules.afterCourseId, courseId))
    .limit(1);
  if (rule) {
    await applyOwed(tx, rule.organisationId, sql`r.after_course_id = ${courseId}`);
  }
}

/**
 * The companies with someone who finished a course and was not given the next one. Also closed
 * ones: whoever looks has to know of them for when they open again.
 */
export async function companiesOwedCourses(db: Database, look: Look): Promise<string[]> {
  const found = await rowsOf<{ id: string }>(
    db,
    owed(sql`r.organisation_id::text as "id"`, lately(look)),
  );
  return found.map(({ id }) => id);
}

/**
 * Gives one company's people what they are owed. Looked up again under the lock, so what another
 * server gave a moment ago is not given twice.
 */
export const giveOwedCourses = (
  db: Database,
  organisationId: string,
  look: Look,
): Promise<GivenOwed> =>
  db.transaction(async (tx) => {
    const hold = await holdIfFree(tx, organisationId);
    return hold === 'held'
      ? { status: 'applied', given: await applyOwed(tx, organisationId, lately(look)) }
      : { status: hold };
  });

/** The rules that waited for a deleted course went with it. Each is recorded on what it gave. */
export async function recordRulesGone(
  tx: Transaction,
  actor: AuditActor,
  afterCourseId: string,
  rules: readonly { id: string; given: string }[],
): Promise<void> {
  await recordAudit(
    tx,
    actor,
    rules.map(({ id: ruleId, given }) => ({
      action: 'enrolment_rule.deleted',
      targetId: given,
      details: { ruleId, kind: 'course', afterCourseId },
    })),
  );
}
