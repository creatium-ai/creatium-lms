import { sql, type SQL } from 'drizzle-orm';
import { notDeletedIn } from './courses/not-deleted.js';
import { rowsOf } from './courses/raw.js';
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

const companyOn = sql`coalesce(
  (select a.remembers from ai_coaches a where a.organisation_id = u.organisation_id), true)`;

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
    sql`select ${companyOn} as "company", not u.coach_memory_off as "learner"
        from users u where ${isPerson(person)} ${hold ? sql`for share of u` : sql``}`,
  );
  return found ?? { company: false, learner: false };
}

/** Deletes every note on the learner's sessions. That they took place, and their score, stay. */
export async function forgetCoachNotes(
  db: Database,
  { organisationId, userId }: Remembered,
): Promise<void> {
  await db.execute(sql`update launch_results r set coach_note = null
    from attempts a join enrolments e on e.id = a.enrolment_id
    where a.id = r.attempt_id and r.coach_note is not null
      and e.user_id = ${userId} and e.organisation_id = ${organisationId}`);
}

/** The learner's own switch. Off deletes what there is, so on again starts empty. */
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
    sql`update launch_results set coach_note = null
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
