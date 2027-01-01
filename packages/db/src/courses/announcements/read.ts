import { and, eq, sql } from 'drizzle-orm';
import { courses } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { notDeleted, notDeletedIn } from '../not-deleted.js';
import { rowsOf, timeText } from '../raw.js';

export interface AnnouncementRow {
  id: string;
  title: string;
  text: string;
  createdAt: string;
}
export interface AnnouncementForAuthor extends AnnouncementRow {
  editedAt: string | null;
  /** The notification that went out with it, and what came of it so far. */
  sent: { at: string; recipients: number; opened: number } | null;
}
export interface CourseKey {
  organisationId: string;
  courseId: string;
}
interface Page {
  limit: number;
  after?: { at: string; id: string };
}

const words = sql`a.id,a.title,a.text,${timeText(sql`a.created_at`)} as "createdAt"`;

/** Newest first, starting after the last one that was read. */
const inCourse = ({ organisationId, courseId }: CourseKey, { limit, after }: Page) => sql`
  where a.organisation_id=${organisationId} and a.course_id=${courseId}
  ${after ? sql`and (a.created_at,a.id) < (${after.at}::timestamptz,${after.id}::uuid)` : sql``}
  order by a.created_at desc,a.id desc limit ${limit}`;

const sent = sql`(select jsonb_build_object('at',${timeText(sql`n.sent_at`)},
    'recipients',count(r.user_id),'opened',count(r.opened_at))
  from notifications n left join notification_receipts r
    on r.notification_id=n.id and r.organisation_id=n.organisation_id
  where n.id=a.id and n.organisation_id=a.organisation_id and n.sent_at is not null
  group by n.id)`;

const forAuthor = sql`${words},case when a.edited_at is not null
  then ${timeText(sql`a.edited_at`)} end as "editedAt",${sent} as sent`;

/** For those who may change the course. Undefined when the company has no such course. */
export async function listAnnouncements(
  db: Database,
  key: CourseKey,
  page: Page,
): Promise<AnnouncementForAuthor[] | undefined> {
  const [course] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(eq(courses.id, key.courseId), eq(courses.organisationId, key.organisationId), notDeleted),
    );
  if ((course as typeof course | undefined) === undefined) {
    return undefined;
  }
  return rowsOf(db, sql`select ${forAuthor} from course_announcements a ${inCourse(key, page)}`);
}

export async function findAnnouncement(
  db: Database,
  { organisationId, courseId, id }: CourseKey & { id: string },
): Promise<AnnouncementForAuthor | undefined> {
  const [row] = await rowsOf<AnnouncementForAuthor>(
    db,
    sql`select ${forAuthor} from course_announcements a where a.id=${id} and a.course_id=${courseId}
        and a.organisation_id=${organisationId}`,
  );
  return row;
}

/**
 * For someone who has the course now: it is published, and their access has not ended. Undefined
 * for everybody else, whether or not there is anything to read.
 */
export async function myAnnouncements(
  db: Database,
  key: CourseKey & { userId: string },
  page: Page,
): Promise<AnnouncementRow[] | undefined> {
  const mine = await rowsOf(
    db,
    sql`select e.id from enrolments e
      join courses c on c.id=e.course_id and c.organisation_id=e.organisation_id
      where e.user_id=${key.userId} and e.organisation_id=${key.organisationId}
        and e.course_id=${key.courseId} and e.removed_at is null and ${stillOpen()}
        and c.published and ${notDeletedIn('c')}`,
  );
  return mine.length === 0
    ? undefined
    : rowsOf(db, sql`select ${words} from course_announcements a ${inCourse(key, page)}`);
}
