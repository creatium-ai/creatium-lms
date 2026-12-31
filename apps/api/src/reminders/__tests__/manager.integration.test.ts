import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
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
import { fillReminders } from '../fill.js';

const ORIGIN = 'https://learn.example.test';
const MANAGER = 'manager@example.test';
const LEARNER = 'learner@example.test';
const {
  dueReminderSettings,
  enrolments,
  mailQueue,
  organisations,
  orgUnitMembers,
  roleAssignments,
} = schema;
const go = new AbortController().signal;
let t: OpenTestDb;
let org: string;
let manager: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  const { db } = t;
  await db.delete(mailQueue);
  await db.delete(schema.mailQueueTurn);
  org = await seedOrganisation(db);
  manager = await seedPerson(db, org, { email: MANAGER, status: 'active' });
  const userId = await seedPerson(db, org, { email: LEARNER, status: 'active' });
  const orgUnitId = await seedUnit(db, org);
  await db.insert(roleAssignments).values({
    organisationId: org,
    orgUnitId,
    userId: manager,
    role: 'manager',
  });
  await db.insert(orgUnitMembers).values({ organisationId: org, orgUnitId, userId });
  const courseId = await seedCourse(db, org, { title: 'First aid' });
  await db.insert(enrolments).values({
    organisationId: org,
    userId,
    courseId,
    dueAt: sql`now() - interval '9 days'`,
  });
  await db.insert(dueReminderSettings).values({
    organisationId: org,
    enabled: true,
    daysBefore: [1],
    daysAfter: [],
    managersSince: sql`now() - interval '14 days'`,
    lookedAt: sql`now() - interval '8 days'`,
  });
});

const round = async (mailer = fakeMailer()) => {
  const queue = { db: t.db, log: silentLog, ...queueMail(mailer, ORIGIN) };
  await lookAtMailQueue(queue, go);
  await lookAtMailQueue(queue, go);
  return mailer.sent;
};

it.each([
  ['false', '/admin/analytics'],
  ['true', '/harbor?to=analytics'],
])('sends one email to the manager with COMPANY_ADDRESSES=%s', async (addresses, path) => {
  vi.stubEnv('COMPANY_ADDRESSES', addresses);
  await t.db
    .update(organisations)
    .set({ slug: addresses === 'true' ? 'harbor' : 'port' })
    .where(eq(organisations.id, org));
  const sent = await round();
  expect(sent).toMatchObject([{ to: MANAGER, subject: '1 person on your teams is late' }]);
  const [{ html, text }] = sent;
  expect(html).toContain(`href="${ORIGIN}${path}" class="button"`);
  expect(text).toContain(`${ORIGIN}${path}\n`);
  expect(html).toMatch(/>First aid<\/td><td[^>]*>9&nbsp;days<\/td>/);
  expect(text).toContain('First aid · 9 days late');
  for (const part of [html, text]) {
    expect(part).toContain('Learner');
    expect(part).not.toContain(LEARNER);
  }
  expect(await t.db.select().from(mailQueue)).toMatchObject([{ kind: 'team_late', state: 'sent' }]);
});

it('keeps the manager’s own learner reminder separate on the same day', async () => {
  const courseId = await seedCourse(t.db, org, { title: 'My training' });
  await t.db.insert(enrolments).values({
    organisationId: org,
    userId: manager,
    courseId,
    dueAt: sql`now() + interval '1 day'`,
  });
  const sent = await round();
  expect(sent.map(({ subject }) => subject).sort()).toEqual([
    '1 person on your teams is late',
    'Due tomorrow: My training',
  ]);
  expect(sent.every(({ to }) => to === MANAGER)).toBe(true);
});

it('sends nothing if the manager loses the team while the email waits', async () => {
  await fillReminders({ db: t.db, log: silentLog }, go);
  expect(await t.db.select().from(mailQueue)).toMatchObject([
    { kind: 'team_late', state: 'waiting' },
  ]);
  await t.db.delete(roleAssignments).where(eq(roleAssignments.organisationId, org));
  expect(await round()).toEqual([]);
  expect(await t.db.select().from(mailQueue)).toEqual([]);
});

it('rechecks the team before retrying a deferred email', async () => {
  const later = fakeMailer(() => ({ outcome: 'failed', reason: 'EENVELOPE 450' }));
  expect(await round(later)).toHaveLength(1);
  expect(await t.db.select().from(mailQueue)).toMatchObject([
    { kind: 'team_late', state: 'waiting', tries: 1, failure: 'EENVELOPE 450' },
  ]);
  await t.db
    .update(enrolments)
    .set({ completedAt: new Date() })
    .where(eq(enrolments.organisationId, org));
  await t.db.update(mailQueue).set({ sendAt: new Date(0) });
  expect(await round()).toEqual([]);
  expect(await t.db.select().from(mailQueue)).toEqual([]);
});

it('does not retry a weekly email the mail server may have accepted', async () => {
  const unsure = fakeMailer(() => ({ outcome: 'failed', reason: 'DEADLINE', unsure: true }));
  expect(await round(unsure)).toHaveLength(1);
  await t.db.update(schema.mailQueueTurn).set({ pausedUntil: new Date(0) });
  expect(await round()).toEqual([]);
  expect(await t.db.select().from(mailQueue)).toMatchObject([
    { kind: 'team_late', state: 'unsure', tries: 1, failure: 'DEADLINE' },
  ]);
});
