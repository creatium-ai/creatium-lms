import { eq } from 'drizzle-orm';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import { pageDoc } from '../../../__tests__/page-seeds.js';
import { policy, seedActor, seedSignedIn } from '../../../__tests__/people.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { savePage } from '../../../lesson-pages/index.js';
import { courses, enrolments } from '../../../schema.js';
import { findCourseWiki, findMyWiki, startCourseWiki } from '../index.js';

export const rights = policy('courses');

/** A published course with two authors, one person in it and one who is not. */
export async function wikiWorld(db: TestDb, course: { published?: boolean } = {}) {
  const organisationId = await seedOrganisation(db);
  const author = await seedActor(db, organisationId, 'author');
  const second = await seedActor(db, organisationId, 'author');
  const courseId = await seedCourse(db, organisationId, { title: 'Listening well', ...course });
  const userId = await seedSignedIn(db, organisationId);
  const outsider = await seedSignedIn(db, organisationId);
  await db.insert(enrolments).values({ organisationId, userId, courseId });
  const key = { organisationId, courseId };
  return {
    organisationId,
    author,
    second,
    courseId,
    userId,
    outsider,
    start: async (actor = author) => {
      const result = await startCourseWiki(db, actor, rights, courseId);
      if (result.status !== 'started') {
        throw new Error(result.status);
      }
      return result.wiki;
    },
    write: async (id: string, revision: number, text: string, by = author) =>
      (
        await savePage(
          db,
          organisationId,
          { id, revision },
          { doc: pageDoc(text), pictureIds: [] },
          by.id,
        )
      ).status,
    now: () => findCourseWiki(db, key),
    readBy: (person: string) => findMyWiki(db, { ...key, userId: person }),
    change: (set: Partial<typeof courses.$inferInsert>) =>
      db.update(courses).set(set).where(eq(courses.id, courseId)),
  };
}
