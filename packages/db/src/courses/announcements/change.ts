import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../../audit.js';
import { holdOpenCompany } from '../../company-access.js';
import { openScene, stillAllowed } from '../../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { courseAnnouncements } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdCourse } from './create.js';
import { findAnnouncement, type AnnouncementForAuthor } from './read.js';

interface Words {
  title: string;
  text: string;
}
export interface AnnouncementEdit extends Words {
  /** What the author saw before changing it. */
  was: Words;
}
export interface AnnouncementKey {
  courseId: string;
  id: string;
}
type Refused = 'not_allowed' | 'not_found';
export type EditAnnouncementResult =
  | { status: 'saved'; announcement: AnnouncementForAuthor }
  | { status: Refused }
  | { status: 'changed_meanwhile'; fields: (keyof Words)[] };

const FIELDS = ['title', 'text'] as const;
const differing = (one: Words, other: Words) =>
  FIELDS.filter((field) => one[field] !== other[field]);

const only = ({ organisationId }: PeopleActor, { courseId, id }: AnnouncementKey) =>
  and(
    eq(courseAnnouncements.id, id),
    eq(courseAnnouncements.courseId, courseId),
    eq(courseAnnouncements.organisationId, organisationId),
  );

/** The announcement, held to the end with its course, or why this person may not change it. */
async function hold(
  tx: Transaction,
  actor: PeopleActor,
  policy: PeoplePolicy,
  key: AnnouncementKey,
): Promise<Words | Refused> {
  const scene = await openScene(tx, actor, policy);
  if (!scene) {
    return 'not_allowed';
  }
  const course = await holdCourse(tx, actor.organisationId, key.courseId);
  await holdOpenCompany(tx, actor.organisationId, 'share');
  if (!(await stillAllowed(scene))) {
    return 'not_allowed';
  }
  if (!course) {
    return 'not_found';
  }
  const [row] = await tx
    .select({ title: courseAnnouncements.title, text: courseAnnouncements.text })
    .from(courseAnnouncements)
    .where(only(actor, key))
    .for('update');
  return (row as typeof row | undefined) ?? 'not_found';
}

/** Changes the words on the course page. What was sent stays as it was, and nothing is sent. */
export const editAnnouncement = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { was, title, text, ...key }: AnnouncementKey & AnnouncementEdit,
): Promise<EditAnnouncementResult> =>
  db.transaction(async (tx) => {
    const before = await hold(tx, actor, policy, key);
    if (typeof before === 'string') {
      return { status: before };
    }
    // The same save asked again finds nothing to change, whatever it says it saw.
    if (differing(before, { title, text }).length > 0) {
      const fields = differing(before, was);
      if (fields.length > 0) {
        return { status: 'changed_meanwhile', fields };
      }
      await tx
        .update(courseAnnouncements)
        .set({ title, text, editedAt: sql`now()` })
        .where(only(actor, key));
      await recordAudit(tx, actor, {
        action: 'course.announcement_changed',
        targetId: key.courseId,
        details: { title },
      });
    }
    const { organisationId } = actor;
    const announcement = await findAnnouncement(tx, { organisationId, ...key });
    return announcement ? { status: 'saved', announcement } : { status: 'not_found' };
  });

/** Takes it off the course page. A notification that was sent stays with the people who got it. */
export const deleteAnnouncement = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  key: AnnouncementKey,
): Promise<'deleted' | Refused> =>
  db.transaction(async (tx) => {
    const before = await hold(tx, actor, policy, key);
    if (typeof before === 'string') {
      return before;
    }
    await tx.delete(courseAnnouncements).where(only(actor, key));
    await recordAudit(tx, actor, {
      action: 'course.announcement_deleted',
      targetId: key.courseId,
      details: { title: before.title },
    });
    return 'deleted';
  });
