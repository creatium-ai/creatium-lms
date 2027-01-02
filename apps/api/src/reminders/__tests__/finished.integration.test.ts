import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { silentLog } from '../../http/request-context.js';
import { fakeMailer } from '../../mail/mailer.js';
import { lookAtMailQueue } from '../../mail-queue/start.js';
import { queueMail } from '../../mail-queue/writers.js';

const ORIGIN = 'https://learn.example.test';
const MANAGER = 'manager@example.test';
const LEARNER = 'learner@example.test';
const { dueReminderSettings, enrolments, mailQueue, orgUnitMembers, roleAssignments } = schema;
const go = new AbortController().signal;
const WEDNESDAY = sql`date_trunc('week', now(), 'UTC') - interval '5 days' + interval '9 hours'`;
let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(async () => {
  const { db } = t;
  await db.delete(mailQueue);
  await db.delete(schema.mailQueueTurn);
  org = await seedOrganisation(db);
  const manager = await seedPerson(db, org, { email: MANAGER, status: 'active' });
  const userId = await seedPerson(db, org, { email: LEARNER, status: 'active' });
  const orgUnitId = await seedUnit(db, org);
  const courseId = await seedCourse(db, org, { title: 'First aid' });
  await db
    .insert(roleAssignments)
    .values({ organisationId: org, orgUnitId, userId: manager, role: 'manager' });
  await db.insert(orgUnitMembers).values({ organisationId: org, orgUnitId, userId });
  await db
    .insert(enrolments)
    .values({ organisationId: org, userId, courseId, completedAt: WEDNESDAY });
  await db.insert(dueReminderSettings).values({
    ...{ organisationId: org, enabled: true, daysBefore: [1], daysAfter: [] },
    completionsSince: sql`now() - interval '14 days'`,
    lookedAt: sql`now() - interval '8 days'`,
  });
});

const round = async (origin: string | undefined = ORIGIN) => {
  const mailer = fakeMailer();
  const queue = { db: t.db, log: silentLog, ...queueMail(mailer, origin) };
  await lookAtMailQueue(queue, go);
  await lookAtMailQueue(queue, go);
  return mailer.sent;
};

it('sends the manager one email about who finished, and no second one', async () => {
  const sent = await round();
  expect(sent).toMatchObject([
    { to: MANAGER, subject: '1 person on your teams finished a course' },
  ]);
  const [{ html, text }] = sent;
  expect(text).toMatch(/Learner\nFirst aid · finished [A-Z][a-z]{2} \d{1,2}\n/);
  expect(html).toContain(`href="${ORIGIN}/admin/analytics" class="button"`);
  for (const part of [html, text]) {
    expect(part).not.toContain(LEARNER);
  }
  await t.db.update(dueReminderSettings).set({ lookedAt: sql`now() - interval '8 days'` });
  expect(await round()).toEqual([]);
  expect(await t.db.select().from(mailQueue)).toMatchObject([
    { kind: 'team_finished', state: 'sent' },
  ]);
});

it('sends nothing when the course is no longer finished as the email goes out', async () => {
  const { fill } = queueMail(fakeMailer(), ORIGIN);
  await fill?.({ db: t.db, log: silentLog }, go);
  expect(await t.db.select().from(mailQueue)).toMatchObject([{ kind: 'team_finished' }]);
  await t.db
    .update(enrolments)
    .set({ completedAt: null })
    .where(eq(enrolments.organisationId, org));
  expect(await round()).toEqual([]);
  expect(await t.db.select().from(mailQueue)).toEqual([]);
});
