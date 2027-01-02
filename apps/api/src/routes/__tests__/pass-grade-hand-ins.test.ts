import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ItemLaunchResponse, MyCourseGrades } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  ASSIGNMENT_ITEM,
  awardsOf,
  expiresIn,
  finishedAt,
  giveCertificates,
  renew,
  renewalsOf,
  seedCourse,
  seedItem,
  seedModule,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});
afterAll(() => w.close());

/** Someone in a course that is one assignment, and passed with 70%. */
async function enrolled() {
  const who = await w.actor([]);
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, ASSIGNMENT_ITEM);
  const learner = { organisationId: w.org, userId: who.id, courseId };
  const [{ id }] = await w.db.insert(schema.enrolments).values(learner).returning();
  const weights = [{ itemId, weight: 1 }];
  const saved = await admin.call('put', `/courses/${courseId}/grade-settings`, {
    was: { enabled: false },
    settings: { enabled: true, weights, passPercent: 70 },
  });
  expect(saved.status).toBe(200);
  /** Hands in, and has it accepted with this score. */
  const scored = async (score: number) => {
    const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
    const { attemptId } = ItemLaunchResponse.parse(launched.body).attempt;
    const work = { id: randomUUID(), work: { format: 'text', text: 'I start with a story.' } };
    await who.call('post', `/me/attempts/${attemptId}/hand-ins`, work);
    const review = `/progress/courses/${courseId}/hand-ins/${work.id}/review`;
    expect((await admin.call('post', review, { decision: 'accept', score })).status).toBe(200);
  };
  const grades = async () =>
    MyCourseGrades.parse((await who.call('get', `/me/courses/${courseId}/grades`)).body);
  return { ...learner, id, scored, grades };
}

/** The same, who passed with 90% and began to renew the certificate they got. */
async function renewing() {
  const who = await enrolled();
  await giveCertificates(w.db, who);
  await who.scored(90);
  await expiresIn(w.db, who, 20);
  expect(await renew(w.db, who)).toMatchObject({ status: 'started' });
  return who;
}

describe('a pass grade and the score of a trainer', () => {
  it.each([
    [69, false],
    [70, true],
  ])('with %i the course is completed: %s', async (score, completed) => {
    const who = await enrolled();
    await who.scored(score);
    expect((await finishedAt(w.db, who.id)) !== null).toBe(completed);
    expect(await who.grades()).toMatchObject({ grade: { score: score / 100 }, completed });
  });

  it('a renewal is not finished by the 90% from before, and the certificate stays', async () => {
    const who = await renewing();
    expect(await who.grades()).toMatchObject({ completed: false, renewing: true });
    await who.scored(50);
    expect(await renewalsOf(w.db, who)).toMatchObject([{ finishedAt: null }]);
    expect(await awardsOf(w.db, who)).toMatchObject([{ withdrawnAt: null }]);
  });

  it('a renewal is finished by a new score that passes', async () => {
    const who = await renewing();
    await who.scored(75);
    expect(await renewalsOf(w.db, who)).toMatchObject([{ finishedAt: expect.any(Date) }]);
    expect(await awardsOf(w.db, who)).toHaveLength(2);
    const mine = await who.grades();
    expect(mine).toMatchObject({ completed: true });
    expect(mine).not.toHaveProperty('renewing');
  });
});
