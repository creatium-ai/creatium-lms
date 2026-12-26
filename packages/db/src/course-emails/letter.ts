import { sql } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { dueOfEnrolment, pathDayOfEnrolment, type DueJson } from '../courses/due.js';
import { rowsOf } from '../courses/raw.js';
import { putBackEmails, type TakenEmail } from '../mail-queue/index.js';
import { type Database } from '../sign-in.js';

export interface LetterCourse {
  id: string;
  title: string;
  /** The day its own page shows: of the course, or of a learning path when that is sooner. */
  dueAt: Date | null;
}

/** What an email about new courses says, as it is at this moment. */
export interface CourseLetter {
  to: string;
  name: string | null;
  company: { name: string; slug: string | null };
  /** The soonest due first, then by name. */
  courses: LetterCourse[];
}

interface Row {
  id: string;
  title: string;
  email: string;
  name: string | null;
  companyName: string;
  slug: string | null;
  due: DueJson;
  pathDay: string | null;
}

const soonest = ({ due, pathDay }: Row): Date | null => {
  const days = [due?.at, pathDay].flatMap((at) => (at ? [new Date(at)] : []));
  return days.sort((one, other) => one.getTime() - other.getTime())[0] ?? null;
};

const NEVER = Infinity;
const byDay = (one: LetterCourse, other: LetterCourse): number => {
  const [first, second] = [one, other].map(({ dueAt }) => dueAt?.getTime() ?? NEVER);
  if (first === second) {
    return one.title.localeCompare(other.title);
  }
  return first < second ? -1 : 1;
};

const readRows = (db: Database, { claim, userId }: TakenEmail): Promise<Row[]> =>
  rowsOf<Row>(
    db,
    sql`select c.id::text as "id", c.title, u.email, u.display_name as "name",
          o.name as "companyName", o.slug, ${dueOfEnrolment} as "due",
          ${pathDayOfEnrolment} as "pathDay"
        from enrolments
        join courses c on c.id = enrolments.course_id
        join users u on u.id = enrolments.user_id and u.status <> 'deactivated'
        join organisations o on o.id = enrolments.organisation_id
        join course_email_settings s on s.organisation_id = o.id
        where enrolments.user_id = ${userId}
          and enrolments.removed_at is null and enrolments.completed_at is null
          and ${stillOpen(sql`enrolments`)}
          and enrolments.course_id in (select q.course_id from mail_queue q where q.claim = ${claim})`,
  );

/**
 * Who the email goes to and the courses in it, or nothing when there is nothing left to say. Asked
 * right before sending: they still have the course, their access has not ended, they did not
 * complete it and are not deactivated, and the company still has these emails on. A course that is not published any more goes back to the
 * queue first, and has an email of its own once it is.
 *
 * Both see the same moment, so each course is either told of as it was then, or waits. When the rows
 * of the queue are changed meanwhile this fails, and the email is tried again.
 */
export async function readCourseLetter(
  db: Database,
  taken: TakenEmail,
): Promise<CourseLetter | undefined> {
  const rows = await db.transaction(
    async (tx) => {
      await putBackEmails(tx, taken);
      return readRows(tx, taken);
    },
    { isolationLevel: 'repeatable read' },
  );
  if (rows.length === 0) {
    return undefined;
  }
  const [{ email, name, companyName, slug }] = rows;
  const courses = rows.map((row) => ({ id: row.id, title: row.title, dueAt: soonest(row) }));
  return { to: email, name, company: { name: companyName, slug }, courses: courses.sort(byDay) };
}
