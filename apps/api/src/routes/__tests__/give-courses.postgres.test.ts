import {
  ErrorBody,
  GIVE_COURSES_CHANGED_SINCE,
  GIVE_COURSES_LIMITS,
  GiveCoursesCheckResponse,
  GiveCoursesResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { meetAt, openRealWorld, POSTGRES_URL, type RealWorld } from '../../__tests__/at-once.js';
import type { Actor } from '../../__tests__/world.js';

const PATH = '/enrolments/several';
const { auditEvents, enrolments, mailQueue } = schema;

interface Choice {
  userIds: string[];
  courseIds: string[];
}

async function counted(admin: Actor, choice: Choice) {
  const check = await admin.call('post', `${PATH}/check`, choice);
  expect(check.status, JSON.stringify(check.body)).toBe(200);
  const { seen } = GiveCoursesCheckResponse.parse(check.body);
  return () => admin.call('post', PATH, { ...choice, seen });
}

it.runIf(process.env.CI)('has PostgreSQL available in CI', () => {
  expect(POSTGRES_URL).toBeTruthy();
});

describe.skipIf(!POSTGRES_URL)('several courses at once', { timeout: 120_000 }, () => {
  let world: RealWorld;
  beforeAll(async () => {
    world = await openRealWorld('give_courses');
  });
  afterAll(() => world?.close());

  const added = (org: string) =>
    and(eq(auditEvents.organisationId, org), eq(auditEvents.action, 'enrolment.added'));

  it('saves one of two overlapping choices of two admins, and nothing of the other', async () => {
    const [first, second] = await world.twoAdmins();
    const { db } = world;
    const org = first.organisationId;
    const people = await Promise.all(
      [1, 2, 3].map(() => seedPerson(db, org, { status: 'active' })),
    );
    const courses = await Promise.all(
      ['Fire', 'Water', 'Air'].map((title) => seedCourse(db, org, { title, published: true })),
    );
    const [winner, other] = await meetAt(world.real, 'enrolments', [
      await counted(first, { userIds: people.slice(0, 2), courseIds: courses.slice(0, 2) }),
      await counted(second, { userIds: people.slice(1), courseIds: courses.slice(1) }),
    ]);
    expect(GiveCoursesResponse.parse(winner.body)).toEqual({ given: 4, existing: 0 });
    expect(other.status).toBe(409);
    expect(ErrorBody.parse(other.body).error.details?.[0].path).toBe(GIVE_COURSES_CHANGED_SINCE);
    expect(await db.$count(enrolments, eq(enrolments.organisationId, org))).toBe(4);
    expect(await db.$count(auditEvents, added(org))).toBe(4);
  });

  it('takes the most people and courses there can be well within a request', async () => {
    const [admin] = await world.twoAdmins();
    const org = admin.organisationId;
    const { pool } = world.real;
    await pool.query('insert into course_email_settings (organisation_id) values ($1)', [org]);
    const { people, courses } = GIVE_COURSES_LIMITS;
    const { rows: users } = await pool.query<{ id: string }>(
      `insert into users (organisation_id, email, status)
       select $1, n || '@example.test', 'active' from generate_series(1, $2::int) n returning id`,
      [org, people],
    );
    const made: string[] = [];
    for (let n = 1; n <= courses; n += 1) {
      made.push(await seedCourse(world.db, org, { title: `Course ${n}`, published: true }));
    }
    const choice = { userIds: users.map(({ id }) => id), courseIds: made };
    const started = performance.now();
    const save = await counted(admin, choice);
    const checked = performance.now() - started;
    const answer = await save();
    const saved = performance.now() - started - checked;
    console.info(`${people * courses} pairs in ms: ${JSON.stringify({ checked, saved })}`);
    expect(GiveCoursesResponse.parse(answer.body).given).toBe(people * courses);
    expect(await world.db.$count(mailQueue, eq(mailQueue.organisationId, org))).toBe(
      people * courses,
    );
    expect(checked).toBeLessThan(10_000);
    expect(saved).toBeLessThan(30_000);
  });
});
