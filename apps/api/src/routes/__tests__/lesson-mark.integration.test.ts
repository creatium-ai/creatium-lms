import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseProgress,
  ErrorBody,
  LessonHistory,
  LessonStanding,
  MyOutline,
} from '@open-lms/contracts';
import { launchItem } from '@open-lms/db';
import { seedInModules, type InModules } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const REASON = 'Attended the class on site';

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});
afterAll(async () => {
  await w.close();
});

const pathOf = ({ courseId, items }: InModules, userId: string) =>
  `/courses/${courseId}/enrolments/${userId}/lessons/${items[0]}/completion`;

async function learner() {
  const who = await w.actor();
  const course = await seedInModules(w.db, w.org, [{ title: 'Intro' }, { title: 'Practice' }]);
  await admin.call('put', `/courses/${course.courseId}/enrolments/${who.id}`);
  return { who, course, at: pathOf(course, who.id) };
}
const historyOf = async ({ courseId }: InModules, userId: string) => {
  const at = `/progress/courses/${courseId}/learners/${userId}/lessons`;
  return LessonHistory.parse((await admin.call('get', at)).body).items;
};

describe('one lesson marked as completed by hand', () => {
  it('is complete for the learner, who is not told why', async () => {
    const { who, course, at } = await learner();
    const res = await admin.call('put', at, { reason: REASON });
    expect(res.status).toBe(200);
    expect(LessonStanding.parse(res.body)).toEqual({ completed: true, courseCompletedAt: null });
    const outline = await who.call('get', `/me/courses/${course.courseId}/outline`);
    expect(MyOutline.parse(outline.body).modules[0].items[0]).toMatchObject({ state: 'completed' });
    expect(JSON.stringify(outline.body)).not.toContain(REASON);
    const [first] = await historyOf(course, who.id);
    expect(first).toMatchObject({ attempt: null, mark: { reason: REASON } });
    const list = await admin.call('get', `/progress/courses/${course.courseId}/learners`);
    const row = CourseProgress.parse(list.body).items.find(({ userId }) => userId === who.id);
    expect(row?.attempt).toMatchObject({ progress: 0.5, unopened: true });
  });

  it('is undone by the mark that was seen, and by no other', async () => {
    const { who, course, at } = await learner();
    await admin.call('put', at, { reason: REASON });
    const other = await admin.call('delete', at, { markId: crypto.randomUUID() });
    expect(other.status).toBe(409);
    expect(ErrorBody.parse(other.body).error.code).toBe('conflict');
    const [{ mark }] = await historyOf(course, who.id);
    const undone = await admin.call('delete', at, { markId: mark?.id });
    expect(undone).toMatchObject({ status: 200, body: { completed: false } });
    expect((await historyOf(course, who.id))[0].mark).toBeNull();
  });

  it('needs a reason, and a lesson they have not finished', async () => {
    const { who, course, at } = await learner();
    expect((await admin.call('put', at, { reason: '  ' })).status).toBe(400);
    expect((await admin.call('put', at, {})).status).toBe(400);
    const nobody = pathOf(course, (await w.actor()).id);
    expect((await admin.call('put', nobody, { reason: REASON })).status).toBe(404);
    const quick = await seedInModules(w.db, w.org, [{ completionRule: 'on_open' }]);
    await admin.call('put', `/courses/${quick.courseId}/enrolments/${who.id}`);
    const request = { organisationId: w.org, userId: who.id, courseId: quick.courseId };
    await launchItem(w.db, { ...request, itemId: quick.items[0] });
    const refused = await admin.call('put', pathOf(quick, who.id), { reason: REASON });
    expect(refused.status).toBe(409);
  });

  it('is refused to everyone who may not change the progress of a course', async () => {
    const { who, at } = await learner();
    const roles = ['manager', 'author', 'auditor'] as const;
    for (const actor of [who, ...(await Promise.all(roles.map((role) => w.actor([role]))))]) {
      expect((await actor.call('put', at, { reason: REASON })).status).toBe(403);
      expect((await actor.call('delete', at, { markId: crypto.randomUUID() })).status).toBe(403);
    }
  });
});
