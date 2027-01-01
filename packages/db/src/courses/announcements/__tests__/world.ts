import { eq } from 'drizzle-orm';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import { policy, seedActor, seedSignedIn } from '../../../__tests__/people.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { courses, enrolments, notificationReceipts, notifications } from '../../../schema.js';
import { createAnnouncement, listAnnouncements, myAnnouncements } from '../index.js';

export const rights = policy('courses');
export const words = { title: 'New lesson', text: 'See https://example.test/news for more.' };
export const PAGE = { limit: 10 };

/** A course with an author, one person in it and one who is not. */
export async function announcementWorld(db: TestDb, course: { published?: boolean } = {}) {
  const organisationId = await seedOrganisation(db);
  const author = await seedActor(db, organisationId, 'author');
  const courseId = await seedCourse(db, organisationId, { title: 'Listening well', ...course });
  const userId = await seedSignedIn(db, organisationId);
  const outsider = await seedSignedIn(db, organisationId);
  await db.insert(enrolments).values({ organisationId, userId, courseId });
  const key = { organisationId, courseId };
  const add = (more: Partial<Parameters<typeof createAnnouncement>[3]> = {}) =>
    createAnnouncement(db, author, rights, {
      id: crypto.randomUUID(),
      courseId,
      ...words,
      notify: false,
      ...more,
    });
  const sent = async () => ({
    notifications: await db
      .select()
      .from(notifications)
      .where(eq(notifications.organisationId, organisationId)),
    people: (
      await db
        .select()
        .from(notificationReceipts)
        .where(eq(notificationReceipts.organisationId, organisationId))
    ).map((row) => row.userId),
  });
  return {
    organisationId,
    author,
    courseId,
    userId,
    outsider,
    add,
    sent,
    all: () => listAnnouncements(db, key, PAGE),
    seenBy: (person: string) => myAnnouncements(db, { ...key, userId: person }, PAGE),
    change: (set: Partial<typeof courses.$inferInsert>) =>
      db.update(courses).set(set).where(eq(courses.id, courseId)),
  };
}
