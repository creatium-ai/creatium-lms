import { sql, type SQL } from 'drizzle-orm';
import { isShown } from './courses/items/shown.js';
import { givenIn } from './courses/items/score.js';
import { notDeletedIn } from './courses/not-deleted.js';
import { rowsOf } from './courses/raw.js';
import { type KeptResult } from './courses/scores.js';
import { type CoachNote } from './schema.js';
import { type Database } from './sign-in.js';

export type { CoachNote };

export interface Remembered {
  organisationId: string;
  userId: string;
}

export interface CoachMemory {
  /** The company's switch, on until an admin turns it off. */
  company: boolean;
  /** The learner's own, on until they turn it off. Nobody asks them first. */
  learner: boolean;
}

/** How long the coach's note on a session is kept. */
export const NOTES_KEPT_DAYS = 180;
const MOST_SESSIONS = 30;
const MOST_COURSES = 10;
const MOST_LESSONS = 5;

const companyOn = sql`coalesce(
  (select a.remembers from ai_coaches a where a.organisation_id = u.organisation_id), true)`;

/** Who came from another LMS for one course has no settings of their own, so nothing is kept. */
const learnerOn = sql`(not u.coach_memory_off
  and not exists (select 1 from lti_shared_people p where p.user_id = u.id))`;

const isPerson = ({ organisationId, userId }: Remembered): SQL =>
  sql`u.id = ${userId} and u.organisation_id = ${organisationId}`;

/**
 * Both switches. With `hold`, inside a transaction, the learner's cannot change before the end of
 * it: a note then lands before they turn memory off, and is deleted with the rest, or not at all.
 */
export async function findCoachMemory(
  db: Database,
  person: Remembered,
  { hold = false } = {},
): Promise<CoachMemory> {
  const [found] = await rowsOf<CoachMemory>(
    db,
    sql`select ${companyOn} as "company", ${learnerOn} as "learner"
        from users u where ${isPerson(person)} ${hold ? sql`for share of u` : sql``}`,
  );
  return found ?? { company: false, learner: false };
}

/** Deletes every note on the learner's sessions. That they took place, and their score, stay. */
export async function forgetCoachNotes(
  db: Database,
  { organisationId, userId }: Remembered,
): Promise<void> {
  await db.execute(sql`update launch_results r set coach_note = null, note_forgotten = true
    from attempts a join enrolments e on e.id = a.enrolment_id
    where a.id = r.attempt_id and not r.note_forgotten
      and e.user_id = ${userId} and e.organisation_id = ${organisationId}`);
}

/** Turning memory off deletes the learner's notes. Their results stay. */
export async function setOwnCoachMemory(
  db: Database,
  person: Remembered,
  isOn: boolean,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update users u set coach_memory_off = ${!isOn}
          where ${isPerson(person)} and u.coach_memory_off = ${isOn}`,
    );
    if (!isOn) {
      await forgetCoachNotes(tx, person);
    }
  });
}

/** Deletes the notes past their time, for every company. Answers how many there were. */
export async function forgetOldCoachNotes(db: Database): Promise<number> {
  const old = await rowsOf(
    db,
    sql`update launch_results set coach_note = null, note_forgotten = true
        where coach_note is not null
          and recorded_at < now() - make_interval(days => ${NOTES_KEPT_DAYS})
        returning launch_id`,
  );
  return old.length;
}

export interface PastSession {
  courseId: string;
  title: string;
  kind: 'coach' | 'roleplay';
  /** The day in UTC, such as `2026-12-20`. */
  on: string;
  daysAgo: number;
  note: CoachNote;
  /** Remembered sessions in this course, this one included. */
  times: number;
}

/** The learner's own remembered sessions in this company, newest first. */
export function findPastSessions(db: Database, person: Remembered): Promise<PastSession[]> {
  return rowsOf<PastSession>(
    db,
    sql`select c.id::text as "courseId", c.title as "title", c.kind as "kind",
          to_char(r.recorded_at at time zone 'UTC', 'YYYY-MM-DD') as "on",
          floor(extract(epoch from now() - r.recorded_at) / 86400)::int as "daysAgo",
          r.coach_note as "note", (count(*) over (partition by c.id))::int as "times"
        from launch_results r
        join attempts a on a.id = r.attempt_id
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join users u on u.id = e.user_id
        where ${isPerson(person)} and r.organisation_id = u.organisation_id
          and e.removed_at is null and ${notDeletedIn('c')}
          and r.coach_note is not null
          and r.recorded_at > now() - make_interval(days => ${NOTES_KEPT_DAYS})
        order by r.recorded_at desc
        limit ${MOST_SESSIONS}`,
  );
}

export interface FinishedLesson {
  title: string;
  kind: 'lesson' | 'assessment' | 'coach' | 'roleplay';
  finishedOn: string;
  practice: number | null;
  /** From 0 to 1: a correction by a trainer, or what questions or accepted work were given. */
  given: number | null;
  note: CoachNote | null;
  scorm: number | null;
  registration: unknown;
  lti: KeptResult['lti'];
}

/**
 * One attempt per module item, or the latest finished attempt for a standalone course.
 * Practice reuses an attempt, so its latest result gives the day as well as the score.
 * A lesson that its author hid since is left out, as on the learner's own pages.
 */
function recentOf({ organisationId, userId }: Remembered): SQL {
  return sql`
    select a.*, c.id as course_id, coalesce(a.title, c.title) as lesson,
      coalesce(a.activity, a.kind) as activity_kind,
      coalesce(a.tool_id, c.lti_tool_id) as tool,
      coalesce(r.recorded_at, a.completed_at) as finished, r.score,
      case when r.recorded_at > now() - make_interval(days => ${NOTES_KEPT_DAYS})
        then r.coach_note end as note
    from enrolments e
    join courses c on c.id = e.course_id
    cross join lateral (
      select t.id, t.completed_at, t.item_id, i.title, i.activity,
        coalesce(i.kind, c.kind) as kind, i.lti_tool_id as tool_id
      from attempts t
      left join course_items i on i.id = t.item_id and i.course_id = c.id
      where t.enrolment_id = e.id and t.completed_at is not null
        and (t.item_id is not null) = c.has_modules
        and (t.item_id is null or (i.id is not null and ${isShown()}))
      order by t.completed_at desc nulls last, t.number desc nulls last
      limit case when c.has_modules then ${MOST_LESSONS} else 1 end
    ) a
    left join lateral (
      select recorded_at, score, coach_note from launch_results
      where attempt_id = a.id and a.kind in ('coach', 'roleplay')
      order by recorded_at desc, launch_id desc limit 1
    ) r on true
    where e.user_id = ${userId} and e.organisation_id = ${organisationId}
      and e.removed_at is null and ${notDeletedIn('c')}
    order by finished desc, a.id limit ${MOST_LESSONS}`;
}

/** Only the five newest need their package or tool results read. */
export function findRecentLessons(db: Database, person: Remembered): Promise<FinishedLesson[]> {
  return rowsOf<FinishedLesson>(
    db,
    sql`with recent as (${recentOf(person)})
        select a.lesson as title,
          case when a.activity_kind in ('assessment', 'coach', 'roleplay')
            then a.activity_kind else 'lesson' end as kind,
          to_char(a.finished at time zone 'UTC', 'YYYY-MM-DD') as "finishedOn",
          a.score as practice, ${givenIn(sql`a`)}::float8 as given, a.note, s.score_scaled as scorm, m.record as registration,
          case when l.score_given is not null then json_build_object(
            'scoreGiven', l.score_given, 'scoreMaximum', l.score_maximum,
            'activityProgress', l.activity_progress, 'gradingProgress', l.grading_progress
          ) end as lti
        from recent a
        left join scorm_attempts s on a.kind = 'scorm' and s.attempt_id = a.id
        left join cmi5_registrations m on a.kind = 'cmi5' and m.attempt_id = a.id
        left join lti_line_items li on a.kind = 'lti' and li.tool_id = a.tool
          and (li.item_id = a.item_id or (a.item_id is null and li.course_id = a.course_id))
        left join lti_results l on l.line_item_id = li.id and l.attempt_id = a.id
          and l.user_id = ${person.userId}
        order by a.finished desc, a.id`,
  );
}

export interface CourseDone {
  title: string;
  on: string;
}

/** Courses the learner finished, the latest first, without the coaches and roleplays. */
export function findCoursesDone(db: Database, person: Remembered): Promise<CourseDone[]> {
  return rowsOf<CourseDone>(
    db,
    sql`select c.title as "title",
          to_char(e.completed_at at time zone 'UTC', 'YYYY-MM-DD') as "on"
        from users u
        join enrolments e on e.user_id = u.id and e.removed_at is null
        join courses c on c.id = e.course_id
        where ${isPerson(person)} and e.completed_at is not null and ${notDeletedIn('c')}
          and coalesce(c.kind not in ('coach', 'roleplay'), true)
        order by e.completed_at desc, c.id
        limit ${MOST_COURSES}`,
  );
}
