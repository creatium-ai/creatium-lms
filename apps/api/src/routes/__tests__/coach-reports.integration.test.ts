import { launchCourse, schema } from '@open-lms/db';
import {
  COACH_CONTENT,
  openTestDb,
  seedCourse,
  seedEnrolment,
  seedOrganisation,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, it, expect } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { findCoachContext } from '../../modules/coach-memory/context.js';
import { registerCoachMemoryRoutes } from '../coach-memory.js';
import { registerLaunchResultRoute } from '../launch-result.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const origins = new Set([COACH_CONTENT.contentUrl]);
const skills = [{ name: 'Listening', score: 0.4, improve: 'Ask more' }];

async function session(contentUrl: string = COACH_CONTENT.contentUrl) {
  const organisationId = await seedOrganisation(t.db);
  const person = await seedEnrolment(t.db, organisationId, { ...COACH_CONTENT, contentUrl });
  const { userId, courseId } = person;
  const launched = await launchCourse(t.db, person);
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  const { app } = testApp(
    (api) => {
      registerLaunchResultRoute(api, () => t.db, origins);
      registerCoachMemoryRoutes(api, () => t.db, origins);
    },
    signedInAs({ ...PERSON, organisationId, id: userId }),
  );
  const report = (body: object) =>
    request(app).post(`/me/launches/${launched.launchId}/result`).send(body).expect(200);
  const context = async () => {
    const result = await findCoachContext(t.db, person, { courseId, kind: 'coach' });
    return JSON.parse(result.context ?? '{}');
  };
  return { app, report, context, person };
}

it('checks the site that opened even after the course address changes', async () => {
  const { person, report, context } = await session('https://other.example.test');
  await t.db.execute(sql`update courses set content_url = ${COACH_CONTENT.contentUrl}
    where id = ${person.courseId}`);
  await report({ score: 0.37, skills });
  const told = await context();
  expect(told.times_here).toBe(1);
  expect(told.recent_lessons[0].score).toBe(37);
  expect(told.recent_lessons[0]).not.toHaveProperty('summary');
});

it('lets a learner delete retained notes while the company has disabled memory', async () => {
  const { app, person, report, context } = await session();
  await report({ skills });
  await t.db
    .insert(schema.aiCoaches)
    .values({ organisationId: person.organisationId, remembers: false });
  await request(app)
    .get('/me/coach-memory')
    .expect(200, { available: false, isOn: true, hasNotes: true });
  await request(app).delete('/me/coach-memory').expect(200, { available: false, isOn: true });
  await t.db.execute(
    sql`update ai_coaches set remembers = true where organisation_id = ${person.organisationId}`,
  );
  expect((await context()).recent_lessons[0]).not.toHaveProperty('summary');
});

it('keeps skills and the first score across partial and empty retries', async () => {
  const { report, context } = await session();
  await report({ skills });
  await report({ score: 0 });
  await report({ score: 0.9 });
  await report({});
  const told = await context();
  expect(told.last_session.summary).toBe('Overall score: 0%. Listening: 40%, Ask more.');
  expect(told.practice[0].scores).toEqual([0]);
});

it('keeps a late score without restoring deleted feedback', async () => {
  const { app, report, context } = await session();
  await report({});
  await request(app).delete('/me/coach-memory').expect(200);
  await report({ score: 0.37, skills });
  const told = await context();
  expect(told.times_here).toBe(1);
  expect(told.recent_lessons[0].score).toBe(37);
  expect(told.recent_lessons[0]).not.toHaveProperty('summary');
});

it('counts earlier sessions with no notes alongside newer ones', async () => {
  const { person, report, context } = await session();
  await report({ skills });
  await t.db.execute(sql`insert into launch_results (launch_id, organisation_id, attempt_id)
    select gen_random_uuid(), organisation_id, attempt_id from launch_results
    where organisation_id = ${person.organisationId}`);
  expect((await context()).times_here).toBe(2);
});

it('counts visits even when the latest 30 sessions were elsewhere', async () => {
  const { report, person, context } = await session();
  await report({ skills });
  const { organisationId, userId } = person;
  const courseId = await seedCourse(t.db, organisationId, COACH_CONTENT);
  await t.db.insert(schema.enrolments).values({ organisationId, userId, courseId });
  const other = await launchCourse(t.db, { organisationId, userId, courseId });
  if (other.status !== 'launched') {
    throw new Error(other.status);
  }
  await t.db
    .execute(sql`insert into launch_results (launch_id, organisation_id, attempt_id, coach_note)
    select gen_random_uuid(), ${organisationId}, ${other.attempt.id}, '{"score":null,"skills":[]}'::jsonb
    from generate_series(1, 30)`);
  expect((await context()).times_here).toBe(1);
});
