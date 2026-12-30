import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrolments } from '../../schema.js';
import { assignByFile } from '../assign-by-file.js';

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
