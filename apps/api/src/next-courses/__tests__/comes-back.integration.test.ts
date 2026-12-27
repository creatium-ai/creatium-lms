import { CourseModules, type LaunchResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, standing } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { looksIn } from '../look.js';

const LINK = { kind: 'link', url: 'https://example.test/page', completionRule: 'on_confirm' };
const THREE_DAYS = 3 * 24 * 3600 * 1000;

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});
afterAll(() => w.close());

async function ok(sent: ReturnType<Actor['call']>): Promise<unknown> {
  const res = await sent;
  expect(res.status).toBeLessThan(300);
  return res.body;
}

/** A published course of two lessons, and a way to take the second one out. */
async function twoLessons() {
  const { id } = (await ok(admin.call('post', '/courses', { title: 'Basics' }))) as { id: string };
  const items = ['One', 'Two'].map((title) => ({ title, content: LINK }));
  const saved = await ok(
    admin.call('put', `/courses/${id}/modules`, {
      revision: 0,
      modules: [{ title: 'Part', items }],
    }),
  );
  const { revision, modules } = CourseModules.parse(saved);
  await ok(admin.call('post', `/courses/${id}/publish`));
  const [{ id: moduleId, items: lessons }] = modules;
  const [{ id: one }] = lessons;
  const left = [{ id: moduleId, title: 'Part', items: [{ id: one, title: 'One' }] }];
  return {
    id,
    one,
    takeTwoOut: () => ok(admin.call('put', `/courses/${id}/modules`, { revision, modules: left })),
  };
}

/** The dates of an enrolment as if all of it had been three days before. */
async function threeDaysLater(courseId: string) {
  const { enrolments } = schema;
  const [row] = await w.db.select().from(enrolments).where(eq(enrolments.courseId, courseId));
  const before = (at: Date | null) => at && new Date(at.getTime() - THREE_DAYS);
  const dates = { completedAt: before(row.completedAt), removedAt: before(row.removedAt) };
  await w.db.update(enrolments).set(dates).where(eq(enrolments.id, row.id));
  return dates;
}

it('someone finished by a change after they left, who comes back days later, gets the next course', async () => {
  const next = await seedCourse(w.db, w.org);
  const first = await twoLessons();
  const target = { kind: 'course', afterCourseId: first.id };
  await ok(admin.call('post', `/courses/${next}/enrolment-rules`, { target }));
  const learner = await w.actor();
  const seat = `/courses/${first.id}/enrolments/${learner.id}`;
  await ok(admin.call('put', seat));
  const launched = await ok(
    learner.call('post', `/me/courses/${first.id}/items/${first.one}/launch`),
  );
  const { attempt } = launched as LaunchResponse;
  await ok(learner.call('post', `/me/attempts/${attempt.attemptId}/complete`));

  await ok(admin.call('delete', seat));
  await first.takeTwoOut();
  const { completedAt, removedAt } = await threeDaysLater(first.id);
  expect(completedAt?.getTime()).toBeGreaterThan(removedAt?.getTime() ?? Infinity);
  // The server runs all the while: its look over everyone at the start was before.
  const look = looksIn(w.db, vi.fn());
  await look();
  expect(await standing(w.db, next)).toEqual([]);

  await ok(admin.call('put', seat));
  for (let minute = 0; minute < 60; minute += 1) {
    await look();
  }

  expect(await standing(w.db, next)).toEqual([learner.id]);
});
