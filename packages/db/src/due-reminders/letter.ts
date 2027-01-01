import { sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { soonestDuesOf } from '../courses/due.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { readForEmail, type TakenEmail } from '../mail-queue/index.js';
import { isMuted } from '../notices/muted.js';
import { type Database } from '../sign-in.js';
import { dayOf, keyOf, RECENT_REMINDERS, remindedToday, remindersOver, TODAY } from './days.js';
import { COURSE_DUE } from './settings.js';

export interface DueLetterCourse {
  id: string;
  title: string;
  dueAt: Date;
  /** How many days from today it is due, by the day in UTC. Below zero when it was due before. */
  inDays: number;
  started: boolean;
}

/** What a reminder says, as it is at this moment. */
export interface DueLetter {
  to: string;
  name: string | null;
  company: { name: string; slug: string | null };
  /** The soonest due first, then by name. */
  courses: DueLetterCourse[];
}

interface Row {
  id: string;
  title: string;
  email: string;
  name: string | null;
  companyName: string;
  slug: string | null;
  dueAt: string;
  inDays: number;
  isAsked: boolean;
  started: boolean;
}

const DUE_AT = timeText(sql`due.at`);
const DAYS_TO_DUE = sql`(${dayOf(sql`due.at`)} - ${TODAY})`;
/** The days are kept in order, the ones furthest from the due date at the ends. */
const SOON_OR_LATE = sql`${DAYS_TO_DUE} between
  -greatest(0, s.days_after[cardinality(s.days_after)]) and greatest(0, s.days_before[1])`;

/** Only a reminder the company still wants can cause an email. */
const isAsked = (claim: string) => sql`exists (select 1 from mail_queue q
  cross join lateral ${RECENT_REMINDERS} reminder
  where q.claim = ${claim} and q.key = ${keyOf(sql`enrolments.id`)})`;

const muted = (): SQL =>
  isMuted(
    { organisationId: sql`enrolments.organisation_id`, userId: sql`enrolments.user_id` },
    COURSE_DUE,
    'email',
  );

const readRows = (db: Database, { claim, organisationId, userId }: TakenEmail): Promise<Row[]> =>
  rowsOf<Row>(
    db,
    sql`select * from (
        select c.id::text as "id", c.title, u.email, u.display_name as "name",
          o.name as "companyName", o.slug, ${DUE_AT} as "dueAt", ${DAYS_TO_DUE}::int as "inDays",
          exists (select 1 from attempts a
            where a.enrolment_id = enrolments.id and a.item_id is null) as started,
          ${isAsked(claim)} as "isAsked", ${SOON_OR_LATE} as "isNear"
        from enrolments
        join ${soonestDuesOf(organisationId, [userId], remindersOver(organisationId))} due
          on due.id = enrolments.id
        join courses c on c.id = enrolments.course_id and c.published
        join users u on u.id = enrolments.user_id and u.status <> 'deactivated'
        join organisations o on o.id = enrolments.organisation_id
        join due_reminder_settings s on s.organisation_id = o.id and s.enabled
        where enrolments.user_id = ${userId} and due.at is not null
          and enrolments.removed_at is null and enrolments.completed_at is null
          and ${stillOpen(sql`enrolments`)}
          and not ${muted()}
          and not ${remindedToday(sql`enrolments.user_id`, COURSE_DUE)}
      ) found
      where "isAsked" or "isNear" order by "dueAt", title, id`,
  );

/**
 * Who the reminder goes to and the courses in it, or nothing when there is nothing left to say. It
 * is about at least one course whose reminder it is time for, and names all others of the person
 * that are due soon or late as well, within the days of the company. All is asked right before
 * sending, as for an email about new courses.
 */
export async function readDueLetter(
  db: Database,
  taken: TakenEmail,
): Promise<DueLetter | undefined> {
  const rows = await readForEmail(db, taken, (tx) => readRows(tx, taken));
  if (!rows.some(({ isAsked }) => isAsked)) {
    return undefined;
  }
  const [{ email, name, companyName, slug }] = rows;
  const courses = rows.map(({ id, title, dueAt, inDays, started }) => ({
    ...{ id, title, inDays, started },
    dueAt: new Date(dueAt),
  }));
  return { to: email, name, company: { name: companyName, slug }, courses };
}
