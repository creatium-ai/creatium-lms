import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  finishedAt,
  seedInModules,
  setOpening,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { seedGroup, seedMember } from '../../../__tests__/groups.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { launchItem } from '../../items/launch.js';
import { countLearnersAgain, learnersToCount } from '../count-again.js';

const { attempts, courses, enrolments, groupMembers, groups } = schema;
const opened = { completionRule: 'on_open' } as const;
let t: OpenTestDb;
let org: string;
let group: string;
// A look goes over every company, so each test has its own database.
beforeEach(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  group = await seedGroup(t.db, org);
});
afterEach(() => t.close());

const join = ({ userId }: InModules) =>
  seedMember(t.db, { organisationId: org, groupId: group, userId });
const leave = ({ userId }: InModules) =>
  t.db.delete(groupMembers).where(eq(groupMembers.userId, userId));

/** Somebody who did the first of so many lessons. The last one is for the group. */
async function learner(lessons: number): Promise<InModules> {
  const who = await seedInModules(t.db, org, Array(lessons).fill(opened));
  const last = who.items.at(-1) ?? '';
  await setOpening(t.db, last, { opensFor: { match: 'all', conditions: [{ group }] } });
  return who;
}
const doFirst = (who: InModules) => launchItem(t.db, { ...who, itemId: who.items[0] });
/** In the group, with only the lesson of the group left. */
async function oneLeft(): Promise<InModules> {
  const who = await learner(2);
  await join(who);
  await doFirst(who);
  return who;
}
const progressOf = async (who: InModules) => {
  const rows = await t.db.select().from(attempts).where(eq(attempts.enrolmentId, who.id));
  return rows.find(({ itemId }) => itemId === null)?.progress;
};
async function look(after: Parameters<typeof learnersToCount>[1] = null, limit?: number) {
  const { courses: found, upTo } = await learnersToCount(t.db, after, limit);
  const finished: number[] = [];
  for (const course of found) {
    finished.push(await countLearnersAgain(t.db, course));
  }
  return { finished, upTo };
}

it('finishes who leaves the group and has done the rest', async () => {
  const who = await oneLeft();
  expect(await look()).toEqual({ finished: [0], upTo: null });
  expect([await progressOf(who), await finishedAt(t.db, who.id)]).toEqual([0.5, null]);
  await leave(who);
  expect(await look()).toMatchObject({ finished: [1] });
  expect(await finishedAt(t.db, who.id)).not.toBeNull();
  // Who is finished is not looked at again, and stays so after they come back.
  await join(who);
  expect(await look()).toEqual({ finished: [], upTo: null });
});

it('counts a lesson more for who joins it', async () => {
  const who = await learner(3);
  await doFirst(who);
  expect(await progressOf(who)).toBe(0.5);
  await join(who);
  await look();
  expect(await progressOf(who)).toBeCloseTo(1 / 3);
});

it('counts it for everyone once the group is removed', async () => {
  const who = await learner(3);
  await doFirst(who);
  await t.db.delete(groups).where(eq(groups.id, group));
  await look();
  expect(await progressOf(who)).toBeCloseTo(1 / 3);
});

it('goes through a few learners at a time, and then starts again', async () => {
  const [one, two] = [await oneLeft(), await oneLeft()];
  await leave(one);
  await leave(two);
  const first = await look(null, 1);
  expect(first.finished).toEqual([1]);
  const second = await look(first.upTo, 1);
  expect(second.finished).toEqual([1]);
  expect(await look(second.upTo, 1)).toEqual({ finished: [], upTo: null });
});

const PAST = new Date(Date.now() - 60_000);
it.each([
  ['lost the course with the group', { removedAt: PAST }, { removedAt: null }],
  ['has no access any more', { endsAt: PAST }, { endsAt: null }],
])('does not finish who %s, until it is back', async (_who, gone, back) => {
  const who = await oneLeft();
  const change = (to: typeof gone | typeof back) =>
    t.db.update(enrolments).set(to).where(eq(enrolments.id, who.id));
  const seen = await learnersToCount(t.db, null);
  await leave(who);
  await change(gone);
  expect(await look()).toEqual({ finished: [], upTo: null });
  // Also when it went just after they were looked up.
  expect(await countLearnersAgain(t.db, seen.courses[0])).toBe(0);
  expect(await finishedAt(t.db, who.id)).toBeNull();
  await change(back);
  expect(await look()).toMatchObject({ finished: [1] });
});

it('leaves out courses that are not open to learners', async () => {
  const who = await oneLeft();
  await leave(who);
  await t.db.update(courses).set({ published: false }).where(eq(courses.id, who.courseId));
  expect(await look()).toEqual({ finished: [], upTo: null });
});
