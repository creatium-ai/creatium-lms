import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { active } from '../notifications/send.js';
import { notifications } from '../schema.js';
import type { Database } from '../sign-in.js';
import { type CourseKey, holdCourse } from './join-rules.js';
import { rowsOf } from './raw.js';
import { managerOf } from './request-manager.js';

interface Notice {
  title: string;
  /** The course has its name in quotes, cut so that all of it fits in a notification. */
  say: (course: string) => string;
}

export const NOTICES = {
  approved: { title: 'You are enrolled', say: (c) => `Your request for ${c} was approved.` },
  approvedToWait: {
    title: 'You are on the waitlist',
    say: (c) => `Your request for ${c} was approved. You get a place as soon as one is free.`,
  },
  placeFree: { title: 'You have a place', say: (c) => `You are now enrolled in ${c}.` },
  declined: { title: 'Request declined', say: (c) => `Your request for ${c} was declined.` },
  offWaitlist: {
    title: 'You are off the waitlist',
    say: (c) => `You are no longer on the waitlist for ${c}.`,
  },
  toAnswer: {
    title: 'People asked for a course',
    say: (c) => `${c} has new requests. Answer them on its People tab.`,
  },
  toAnswerForTeam: {
    title: 'Your team asked for a course',
    say: (c) =>
      `${c} has new requests from people who report to you. Answer them under Notifications.`,
  },
} as const satisfies Record<string, Notice>;

const LONGEST_NAME = 80;
/** Counted as the limit of a message counts, where most emoji are two. None is cut in half. */
function quoted(title: string): string {
  if (title.length <= LONGEST_NAME) {
    return `“${title}”`;
  }
  let name = '';
  for (const letter of title) {
    if (name.length + letter.length >= LONGEST_NAME) {
      break;
    }
    name += letter;
  }
  return `“${name}…”`;
}

interface Course extends CourseKey {
  title: string;
}

/** Puts one notification in the inbox of the active people of the company that `who` picks. */
async function deliver(tx: Transaction, course: Course, who: SQL, notice: Notice, reason = '') {
  const { organisationId, courseId, title } = course;
  const people = await rowsOf<{ id: string }>(
    tx,
    sql`select u.id::text as id from users u
      where u.organisation_id=${organisationId} and ${active} and ${who}`,
  );
  if (people.length === 0) {
    return;
  }
  const [{ id }] = await tx
    .insert(notifications)
    .values({
      organisationId,
      courseId,
      title: notice.title,
      message: [notice.say(quoted(title)), reason].join(' ').trim(),
      audience: 'people',
      audienceName: people.length === 1 ? '1 person' : `${people.length} people`,
      sentAt: sql`now()`,
      automatic: true,
    })
    .returning({ id: notifications.id });
  const ids = sql.param(people.map((one) => one.id));
  await tx.execute(sql`insert into notification_receipts (organisation_id,notification_id,user_id)
    select ${organisationId},${id},person from unnest(${ids}::uuid[]) as person`);
}

export async function tellPeople(
  tx: Transaction,
  course: Course,
  people: readonly string[],
  notice: Notice,
  reason?: string,
): Promise<void> {
  if (people.length > 0) {
    const who = sql`u.id = any(${sql.param([...people])}::uuid[])`;
    await deliver(tx, course, who, notice, reason);
  }
}

/**
 * Requests nobody was told of yet, and no word about this course in the last day. Those a direct
 * manager answers are not in it, until that manager is gone.
 */
const untold = sql`(s.requests_told_at is null or s.requests_told_at <= now() - interval '1 day')
  and exists (select 1 from course_requests r where r.course_id=s.course_id
    and r.waiting_since is null and ${managerOf} is null
    and (r.created_at > coalesce(s.requests_told_at, '-infinity')
      or r.told_manager_id is not null))`;

const AT_ONCE = 100;
export const coursesToTellOf = (db: Database): Promise<CourseKey[]> =>
  rowsOf<CourseKey>(
    db,
    sql`select s.course_id::text as "courseId", s.organisation_id::text as "organisationId"
      from course_catalog_settings s
      where ${untold} and ${openOrganisation(sql`s.organisation_id`)} limit ${AT_ONCE}`,
  );

/** Tells everyone with one of `roles` across the company, at most once a day for each course. */
export const tellOfRequests = (db: Database, key: CourseKey, roles: readonly string[]) =>
  db.transaction(async (tx) => {
    const course = await holdCourse(tx, key);
    if (!course) {
      return false;
    }
    const told = await rowsOf(
      tx,
      sql`update course_catalog_settings s set requests_told_at=clock_timestamp()
        where s.course_id=${key.courseId} and ${untold} returning s.course_id`,
    );
    if (told.length === 0) {
      return false;
    }
    await tx.execute(sql`update course_requests r set told_manager_id=null
      where r.course_id=${key.courseId} and r.told_manager_id is not null and ${managerOf} is null`);
    const answers = sql`exists (select 1 from role_assignments a where a.user_id=u.id
      and a.organisation_id=u.organisation_id and a.org_unit_id is null
      and a.role = any(${sql.param([...roles])}::text[]))`;
    await deliver(tx, { ...key, ...course }, answers, NOTICES.toAnswer);
    return true;
  });
