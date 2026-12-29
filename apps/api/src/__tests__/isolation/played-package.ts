import { eq } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { type OpenTestDb } from '@open-lms/db/testing';
import { cmi5 } from '@open-lms/standards';
import { courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { actorOf } from '../../cmi5/records.js';

const WEB = 'https://learn.example.test';

/**
 * `seedEveryTable` keeps a stand-in for how far a cmi5 package was played. A report reads it, so
 * here it is one the cmi5 library made.
 */
export async function keepRealCmi5Records(
  db: OpenTestDb['db'],
  organisationId: string,
  userId: string,
): Promise<void> {
  const read = cmi5.readCmi5CourseStructure(courseXml());
  if (!read.ok) {
    throw new Error('the course structure of the tests cannot be read');
  }
  const { cmi5Registrations } = schema;
  const isTheirs = eq(cmi5Registrations.organisationId, organisationId);
  const [{ id: registration }] = await db.select().from(cmi5Registrations).where(isTheirs);
  const begun = {
    registration,
    actor: actorOf(WEB, userId),
    activityIdBase: `${WEB}/xapi/courses/one`,
    course: read.course,
  };
  const { registration: record } = cmi5.startCmi5Registration(begun, { now: Date.now() });
  await db.update(cmi5Registrations).set({ record }).where(isTheirs);
}
