import { afterAll, beforeAll, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { ACCEPT, longAway, REVISE, seedAssignment } from './assignment-seeds.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

it('counts handing in as activity of the learner', async () => {
  const a = await seedAssignment(t.db, org);
  const { longAgo, read } = await longAway(t.db, a);
  await a.handedIn();
  const now = await read();
  // The person, the lesson and the course.
  expect(now).toHaveLength(3);
  for (const at of now) {
    expect(at.getTime()).toBeGreaterThan(longAgo.getTime());
  }
});

it.each([
  ['accepted', ACCEPT],
  ['sent back', REVISE],
])('does not count work that is %s as activity of the learner', async (_what, answer) => {
  const a = await seedAssignment(t.db, org);
  const id = await a.handedIn();
  const { longAgo, read } = await longAway(t.db, a);
  expect(await a.review(id, answer)).toMatchObject({ status: 'saved' });
  expect(await read()).toEqual([longAgo, longAgo, longAgo]);
  expect((await finishedAt(t.db, a.id)) !== null).toBe(answer === ACCEPT);
});
