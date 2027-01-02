import { eq } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson, type OpenTestDb } from '@open-lms/db/testing';

/** Somebody who reports to the caller asked for a course, in a company where managers answer. */
export async function teamRequest(
  db: OpenTestDb['db'],
  organisationId: string,
  directManagerId: string,
): Promise<string> {
  await db
    .update(schema.organisations)
    .set({ requestsToManager: true })
    .where(eq(schema.organisations.id, organisationId));
  const userId = await seedPerson(db, organisationId, { status: 'active' });
  await db.insert(schema.workDetails).values({ organisationId, userId, directManagerId });
  const courseId = await seedCourse(db, organisationId, { title: 'A course to ask for' });
  await db
    .insert(schema.courseCatalogSettings)
    .values({ organisationId, courseId, enabled: true, askFirst: true });
  const [{ id }] = await db
    .insert(schema.courseRequests)
    .values({ organisationId, courseId, userId })
    .returning();
  return id;
}
