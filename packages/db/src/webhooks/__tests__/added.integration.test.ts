import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, unnamed } from '../../__tests__/course-seeds.js';
import { seedRule } from '../../__tests__/enrolment-rules.js';
import { expiresIn, giveCertificates, renew } from '../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrolByHand, removeByHand } from '../../courses/enrol-by-hand.js';
import { launchCourse } from '../../courses/launch.js';
import { confirmCompletion } from '../../courses/progress.js';
import { courses, enrolments, users, webhookDeliveries } from '../../schema.js';
import { companyWithWebhook, eventsOf, messagesOf } from './world.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  ({ org } = await companyWithWebhook(t.db));
});

const told = () => eventsOf(t.db, org);
const forget = () => t.db.delete(webhookDeliveries);

describe('somebody who gets a course', () => {
  it('is told of by id, with the title of the course and nothing of the person', async () => {
    const [courseId, userId] = [
      await seedCourse(t.db, org, { title: 'Fire safety' }),
      await seedPerson(t.db, org, { displayName: 'Ada', status: 'active' }),
    ];
    await enrolByHand(t.db, unnamed(org), { courseId, userId });
    const [message, ...more] = await messagesOf(t.db, org);
    expect(more).toEqual([]);
    expect(message).toMatchObject({
      ...{ event: 'person.enrolled', state: 'waiting', tries: 0, certificateId: null },
      ...{ userId, courseId, courseTitle: 'Fire safety' },
    });
    // Not again for the same enrollment.
    await enrolByHand(t.db, unnamed(org), { courseId, userId });
    expect(await told()).toHaveLength(1);
    await removeByHand(t.db, unnamed(org), { courseId, userId });
    await enrolByHand(t.db, unnamed(org), { courseId, userId });
    expect(await told()).toEqual(['person.enrolled', 'person.enrolled']);
  });

  it('is told of when a rule gives it, each person once', async () => {
    for (let n = 0; n < 3; n += 1) {
      await seedPerson(t.db, org, { status: 'active' });
    }
    const people = await t.db.$count(users, eq(users.organisationId, org));
    await seedRule(t.db, org, await seedCourse(t.db, org), { kind: 'organisation' });
    expect(new Set((await messagesOf(t.db, org)).map(({ userId }) => userId)).size).toBe(people);
    expect(await told()).toHaveLength(people);
  });

  it('is not told of when the enrollment was made earlier and is copied here', async () => {
    const userId = await seedPerson(t.db, org, { status: 'active' });
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const values = { organisationId: org, courseId: await seedCourse(t.db, org), userId };
    await t.db.insert(enrolments).values({ ...values, createdAt });
    expect(await told()).toEqual([]);
  });
});

describe('a course that is finished', () => {
  const finish = async (who: Awaited<ReturnType<typeof seedEnrolment>>) => {
    const launched = await launchCourse(t.db, who);
    const attemptId = 'attempt' in launched ? launched.attempt.id : launched.status;
    await confirmCompletion(t.db, { ...who, attemptId });
  };

  it('is told of once, with its certificate, and again when that is renewed', async () => {
    const who = await seedEnrolment(t.db, org);
    await giveCertificates(t.db, who);
    await forget();
    await finish(who);
    await finish(who);
    expect(await told()).toEqual(['certificate.given', 'course.completed']);
    const [given] = await messagesOf(t.db, org);
    expect(given.certificateId).not.toBeNull();
    await expiresIn(t.db, who, 10);
    await forget();
    expect(await renew(t.db, who)).toMatchObject({ status: expect.any(String) });
    await finish(who);
    expect(await told()).toEqual(['certificate.given', 'course.completed']);
  });

  it('tells of a certificate once the person has a name for it', async () => {
    const who = await seedEnrolment(t.db, org);
    await giveCertificates(t.db, who);
    await t.db.update(users).set({ displayName: null }).where(eq(users.id, who.userId));
    await forget();
    await finish(who);
    expect(await told()).toEqual(['course.completed']);
    await t.db.update(users).set({ displayName: 'Amelia Rose' }).where(eq(users.id, who.userId));
    expect(await told()).toEqual(['course.completed', 'certificate.given']);
  });

  it('is finished all the same when its message cannot be added', async () => {
    const who = await seedEnrolment(t.db, org);
    await t.db.execute(
      sql`alter table webhook_deliveries add constraint test_failure check (course_title <> 'Blocked')`,
    );
    await t.db.update(courses).set({ title: 'Blocked' }).where(eq(courses.id, who.courseId));
    await forget();
    await finish(who);
    const [row] = await t.db.select().from(enrolments).where(eq(enrolments.id, who.id));
    expect(row.completedAt).not.toBeNull();
    expect(await told()).toEqual([]);
    await t.db.execute(sql`alter table webhook_deliveries drop constraint test_failure`);
  });
});

describe('nothing is added', () => {
  it('for an event the admin did not choose, or for another company', async () => {
    const other = await companyWithWebhook(t.db, ['course.completed']);
    await seedEnrolment(t.db, other.org);
    expect(await eventsOf(t.db, other.org)).toEqual([]);
    expect(await told()).toEqual([]);
  });

  it('for a company without a webhook', async () => {
    const plain = await seedOrganisation(t.db);
    await seedEnrolment(t.db, plain);
    expect(await eventsOf(t.db, plain)).toEqual([]);
  });
});
