import { eq } from 'drizzle-orm';
import { seedOrganisation, seedPerson, type TestDb } from '../../../__tests__/test-db.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { courses, users } from '../../../schema.js';
import { type AssistedActor, type NewWaitingChange } from '../keep.js';

export interface LiveCourse {
  courseId: string;
  asker: AssistedActor;
  /** Somebody else who may change the course, in the web app. */
  person: { id: string; organisationId: string; requestId: string };
}

/** A published course with one lesson, and two people of its company. */
export async function seedLiveCourse(db: TestDb): Promise<LiveCourse> {
  const organisationId = await seedOrganisation(db);
  const [asker, person] = [
    await seedPerson(db, organisationId),
    await seedPerson(db, organisationId),
  ];
  await db.update(users).set({ displayName: 'Asha Rao' }).where(eq(users.id, asker));
  const [{ id: courseId }] = await db
    .insert(courses)
    .values({ organisationId, title: 'Fire safety', hasModules: true, published: true })
    .returning({ id: courses.id });
  await seedItem(db, await seedModule(db, { organisationId, courseId }));
  return {
    courseId,
    asker: { id: asker, organisationId, requestId: 'req-ask', via: 'claude' },
    person: { id: person, organisationId, requestId: 'req-decide' },
  };
}

export const aNewModule = (courseId: string, revision = 0): NewWaitingChange => ({
  courseId,
  from: { about: 'outline', revision },
  change: { kind: 'new_module', params: { courseId }, body: { revision, title: 'Exits' } },
});
