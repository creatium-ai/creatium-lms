import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  AssignmentSaved,
  AssignmentsPage,
  EnrolmentRuleSaved,
  EnrolmentRulesPage,
  MyCourse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { stored } from '@open-lms/db/testing';
import { NO_DUE, pathCalls, toPerson } from '../../__tests__/learning-paths.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let admin: Actor;
let other: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
  other = await w.actor(['admin']);
});

afterAll(() => w.close());

async function groupRule(course: string, userId: string) {
  const organisationId = w.org;
  const [group] = await w.db
    .insert(schema.groups)
    .values({ organisationId, name: 'Sales' })
    .returning();
  await w.db.insert(schema.groupMembers).values({ organisationId, groupId: group.id, userId });
  return {
    url: `/courses/${course}/enrolment-rules`,
    target: { kind: 'group', groupId: group.id },
    saved: EnrolmentRuleSaved,
    page: EnrolmentRulesPage,
  };
}

async function pathAssignment(course: string, userId: string) {
  const path = await pathCalls(w, admin).path([course]);
  return {
    url: `/learning-paths/${path}/assignments`,
    target: toPerson(userId),
    saved: AssignmentSaved,
    page: AssignmentsPage,
  };
}

async function expectAccess(learner: Actor, course: string, enabled: boolean) {
  const res = await learner.call('get', `/me/courses/${course}`);
  expect(res.status).toBe(enabled ? 200 : 403);
  if (enabled) {
    expect(MyCourse.parse(res.body).available).toBe(true);
  }
  const rows = await stored.enrolmentsOf(w.db, learner.id);
  const active = rows.filter((row) => row.courseId === course && row.removedAt === null);
  expect(active).toHaveLength(enabled ? 1 : 0);
}

it.each([
  ['group rule', groupRule],
  ['path assignment', pathAssignment],
] as const)('creates a new %s after another admin removes the original', async (_, prepare) => {
  const learner = await w.actor();
  const course = await pathCalls(w, admin).course('Safety');
  const { url, target, saved, page } = await prepare(course, learner.id);
  const give = async () => {
    const post = () => admin.call('post', url, { target, due: NO_DUE });
    const first = await post();
    expect(first.status).toBe(201);
    const assignment = saved.parse(first.body);
    const repeated = await post();
    expect(repeated.status).toBe(200);
    expect(repeated.body).toEqual({ ...assignment, created: false });
    return assignment.id;
  };
  const list = async () => page.parse((await admin.call('get', url)).body);
  const originalId = await give();
  await expectAccess(learner, course, true);

  const seen = new URLSearchParams({ dueWas: JSON.stringify(NO_DUE) });
  const remove = () => other.call('delete', `${url}/${originalId}?${seen}`);
  expect((await remove()).status).toBe(204);
  await expectAccess(learner, course, false);
  expect(await list()).toEqual({ items: [], nextCursor: null });

  // After checking the list, the admin deliberately gives access again.
  const newId = await give();
  expect(newId).not.toBe(originalId);
  expect((await remove()).status).toBe(404);
  expect((await list()).items).toMatchObject([{ id: newId }]);
  await expectAccess(learner, course, true);
});
