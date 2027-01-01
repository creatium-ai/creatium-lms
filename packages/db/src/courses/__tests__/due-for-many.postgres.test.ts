import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { auditEvents, enrolments, roleAssignments, users } from '../../schema.js';
import { changeDueForMany, lookAtDueForMany } from '../due-for-many.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const DUE = new Date('2990-06-01T23:59:59.000Z');
const MANY = 3000;
const POLICY = policy('people');

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('one due date for thousands of people', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;
  let actor: PeopleActor;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'due_for_many');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
    const id = await seedPerson(db, org, { status: 'active' });
    await db.insert(roleAssignments).values({ organisationId: org, userId: id, role: 'admin' });
    actor = { id, organisationId: org, requestId: 'req-1' };
  });
  afterAll(async () => {
    await pg.close();
  });

  it('is saved once when it is pressed twice at the same moment', async () => {
    const courseId = await seedCourse(db, org);
    const people = Array.from({ length: MANY }, (_, number) => ({
      organisationId: org,
      email: `many-${number}@example.test`,
    }));
    const made = await db.insert(users).values(people).returning({ userId: users.id });
    await db
      .insert(enrolments)
      .values(made.map(({ userId }) => ({ organisationId: org, courseId, userId, byHand: true })));
    const asked = { courseId, dueAt: DUE, who: { status: 'all' } as const };
    const looked = await lookAtDueForMany(db, org, asked);
    const seen = looked.status === 'looked' ? looked.look.seen : '';
    const change = { ...asked, seen, limit: MANY };
    const answers = await Promise.all(
      [1, 2].map(() => changeDueForMany(db, actor, POLICY, change)),
    );
    const changed = answers.map((answer) => (answer.status === 'saved' ? answer.changed : -1));
    expect(changed.sort((a, b) => a - b)).toEqual([0, MANY]);
    const dates = await db.select().from(enrolments).where(eq(enrolments.courseId, courseId));
    expect(dates.every(({ dueAt }) => dueAt?.getTime() === DUE.getTime())).toBe(true);
    const records = await db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
    expect(records).toHaveLength(MANY + 1);
  });
});
