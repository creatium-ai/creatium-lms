import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { auditEvents, enrolments } from '../../schema.js';
import { assignByFile, type Assignment } from '../assign-by-file.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

it.each(['person', 'course'])('rejects a file with a %s from another company', async (foreign) => {
  const { db } = t;
  const org = await seedOrganisation(db);
  const other = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'admin');
  const userId = await seedPerson(db, foreign === 'person' ? other : org, { status: 'active' });
  const courseId = await seedCourse(db, foreign === 'course' ? other : org);
  const result = await assignByFile(db, admin, policy('people'), async () => [
    { userId, courseId, dueAt: null, endsAt: null, endIsNew: false },
  ]);
  expect(result).toEqual({ status: 'changed_since' });
  expect(await db.$count(enrolments)).toBe(0);
});

it('writes the record of all of it together, and none when there was nothing to do', async () => {
  const { db } = t;
  const org = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'admin');
  const userId = await seedPerson(db, org, { status: 'active' });
  const courseId = await seedCourse(db, org);
  const send = (given: readonly Assignment[]) =>
    assignByFile(
      db,
      admin,
      policy('people'),
      async () => given,
      ({ length }) => ({
        action: 'enrolment.several_added',
        targetId: org,
        details: { people: '1', courses: '1', enrolments: String(length) },
      }),
    );
  await send([{ userId, courseId, dueAt: null, endsAt: null, endIsNew: false }]);
  await send([]);
  const rows = await db
    .select({
      action: auditEvents.action,
      target: auditEvents.targetId,
      details: auditEvents.details,
    })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, org));
  expect(rows).toHaveLength(2);
  expect(rows).toEqual(
    expect.arrayContaining([
      {
        action: 'enrolment.several_added',
        target: org,
        details: { people: '1', courses: '1', enrolments: '1' },
      },
      { action: 'enrolment.added', target: userId, details: { courseId } },
    ]),
  );
});
