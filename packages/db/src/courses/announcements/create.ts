import { and, eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../../audit.js';
import { holdOpenCompany } from '../../company-access.js';
import { atLimit, notifyCourse } from '../../notifications/change.js';
import { openScene, stillAllowed } from '../../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { courseAnnouncements, courses, notifications } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { notDeleted } from '../not-deleted.js';
import { findAnnouncement, type AnnouncementForAuthor } from './read.js';

export interface NewAnnouncement {
  /** Made by the caller, so the same call asked twice is one announcement. */
  id: string;
  courseId: string;
  title: string;
  text: string;
  notify: boolean;
}
/**
 * `not_published`: nobody could open what the notification is about. `limit`: the company has sent
 * as many as it may today. `taken`: the id stands for something else, or for one deleted since.
 * `differs`: it is there already, with other words or sent otherwise, and nothing was changed.
 */
export type CreateAnnouncementResult =
  | { status: 'saved'; announcement: AnnouncementForAuthor }
  | { status: 'not_allowed' | 'not_found' | 'not_published' | 'limit' | 'taken' | 'differs' };

const NOTIFICATION_LENGTH = 300;

/**
 * A notification holds less than an announcement; its link leads to the rest. Counted as the inbox
 * counts, where an emoji is two, and never cut through the middle of one.
 */
export function shortened(text: string): string {
  if (text.length <= NOTIFICATION_LENGTH) {
    return text;
  }
  const cut = text.slice(0, NOTIFICATION_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '');
  return `${cut.trimEnd()}…`;
}

export async function holdCourse(tx: Transaction, organisationId: string, courseId: string) {
  const [course] = await tx
    .select({ id: courses.id, title: courses.title, published: courses.published })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
    .for('share');
  return course as typeof course | undefined;
}

async function wasSent(tx: Transaction, id: string): Promise<boolean> {
  return (await tx.$count(notifications, eq(notifications.id, id))) > 0;
}

/** What is there under the id, when that is what was asked for. */
function asAsked(
  announcement: AnnouncementForAuthor | undefined,
  { title, text, notify }: NewAnnouncement,
): CreateAnnouncementResult {
  if (!announcement) {
    return { status: 'taken' };
  }
  const isSame =
    announcement.title === title &&
    announcement.text === text &&
    (announcement.sent !== null) === notify;
  return isSame ? { status: 'saved', announcement } : { status: 'differs' };
}

type Held = NonNullable<Awaited<ReturnType<typeof holdCourse>>>;

async function save(
  tx: Transaction,
  actor: PeopleActor,
  course: Held,
  wanted: NewAnnouncement,
): Promise<CreateAnnouncementResult> {
  const { id, title, text, notify } = wanted;
  const { organisationId } = actor;
  const key = { organisationId, courseId: course.id, id };
  const added = await tx
    .insert(courseAnnouncements)
    .values({ ...key, title, text })
    .onConflictDoNothing()
    .returning({ id: courseAnnouncements.id });
  if (added.length > 0) {
    if (notify) {
      await notifyCourse(tx, actor, course, { id, title, message: shortened(text) });
    }
    await recordAudit(tx, actor, {
      action: 'course.announcement_added',
      targetId: course.id,
      details: { title },
    });
  }
  return asAsked(await findAnnouncement(tx, key), wanted);
}

/**
 * Adds an announcement and, if asked, sends it to the people of the course through the company's
 * notifications: all or nothing. The locks come in the order of `createNotification`.
 */
export const createAnnouncement = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: NewAnnouncement,
): Promise<CreateAnnouncementResult> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return { status: 'not_allowed' };
    }
    const course = await holdCourse(tx, organisationId, wanted.courseId);
    const limited = wanted.notify
      ? await atLimit(tx, organisationId)
      : await holdOpenCompany(tx, organisationId, 'share').then(() => false);
    if (!(await stillAllowed(scene))) {
      return { status: 'not_allowed' };
    }
    if (!course) {
      return { status: 'not_found' };
    }
    // Asked again after its answer was lost: what may be sent now does not matter any more.
    const announcement = await findAnnouncement(tx, { organisationId, ...wanted });
    if (announcement) {
      return asAsked(announcement, wanted);
    }
    if (await wasSent(tx, wanted.id)) {
      return { status: 'taken' };
    }
    if (wanted.notify && !course.published) {
      return { status: 'not_published' };
    }
    return limited ? { status: 'limit' } : save(tx, actor, course, wanted);
  });
