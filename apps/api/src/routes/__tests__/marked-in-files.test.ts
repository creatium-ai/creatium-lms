import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { openWorld, seedTree, type Caller, type World } from '../../__tests__/org-tree-world.js';

// Marked at 01:30 in India on December 26, which is still December 25 in UTC.
const MARKED = {
  completedAt: new Date('2026-12-25T20:00:00Z'),
  completedReason: 'Attended the class on site',
  completedDay: '2026-12-26',
};

let w: World;
let admin: Caller;
let courseId: string;

beforeAll(async () => {
  w = await openWorld();
  const { org } = await seedTree(w.db);
  admin = await w.signedIn(org, 'admin');
  courseId = await seedCourse(w.db, org, { title: 'Fire safety' });
  const userId = await seedPerson(w.db, org, { displayName: 'Ada', status: 'active' });
  const enrolment = { organisationId: org, userId, courseId, ...MARKED };
  await w.db.insert(schema.enrolments).values(enrolment);
});
afterAll(() => w.close());

it.each([
  ['one course', () => `/progress/courses/${courseId}/learners/export`],
  ['every course', () => '/progress/learners/export'],
])('the file of %s has the day that was marked by hand', async (_what, path) => {
  const { status, text } = await w.as(admin).get(path());
  expect(status).toBe(200);
  expect(text).toContain('"Finished"');
  expect(text).toContain('"2026-12-26"');
  expect(text).not.toContain('2026-12-25');
});
