import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson, seedUnit } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { type LogEntry } from '../../http/request-context.js';
import { startCatcher, type Catcher } from '../../mail/__tests__/catcher.js';
import { smtpMailer, type SmtpMailer } from '../../mail/smtp.js';
import { lookAtMailQueue } from '../../mail-queue/start.js';
import { queueMail } from '../../mail-queue/writers.js';
import { fillReminders } from '../fill.js';

// From an admin who gives a due date, through the API, to the email at a real mail server.
const ORIGIN = 'https://learn.example.test';
const ON = {
  enabled: true,
  managers: false,
  completions: false,
  daysBefore: [7, 1],
  daysAfter: [1, 7],
};
const { dueReminderSettings, enrolments, mailQueue } = schema;

let catcher: Catcher;
let mailer: SmtpMailer;
let world: World;
let admin: Actor;
let learner: Actor;
let logged: LogEntry[];

beforeAll(async () => {
  catcher = await startCatcher();
  mailer = smtpMailer({
    host: '127.0.0.1',
    port: catcher.port,
    secure: false,
    from: 'no-reply@lms.test',
  });
  world = await openWorld({ invites: { mailer, webOrigin: ORIGIN } });
  admin = await world.actor(['it_admin']);
});
afterAll(async () => {
  mailer.close();
  await catcher.close();
  await world.close();
});
beforeEach(async () => {
  catcher.mails.length = 0;
  logged = [];
  await world.db.delete(enrolments);
  await world.db.delete(mailQueue);
  await world.db.delete(dueReminderSettings);
  learner = await world.actor();
  expect((await admin.call('put', '/admin/reminders', ON)).status).toBe(200);
});

const look = () =>
  lookAtMailQueue(
    { db: world.db, log: (entry) => void logged.push(entry), ...queueMail(mailer, ORIGIN) },
    new AbortController().signal,
  );
const anHourLater = async () => {
  const lookedAt = sql`${dueReminderSettings.lookedAt} - interval '1 hour'`;
  await world.db.update(dueReminderSettings).set({ lookedAt });
  await look();
};
const subjects = () => catcher.mails.map(({ subject }) => subject);

/** The course, due at the end of a day, given by the admin through the API. */
const give = async (title: string, inDays: number): Promise<string> => {
  const course = await seedCourse(world.db, world.org, { title });
  const at = new Date(Date.now() + inDays * 86_400_000);
  at.setUTCHours(23, 59, 59, 0);
  const due = { kind: 'fixed', at: at.toISOString() };
  const path = `/courses/${course}/enrolments/${learner.id}`;
  expect((await admin.call('put', path, { due })).status).toBeLessThan(300);
  return course;
};

it('sends one email that day, however often it looks, with a link that opens the course', async () => {
  const course = await give('Fire safety', 7);
  await look();
  expect(catcher.mails).toEqual([]);
  await anHourLater();
  await anHourLater();
  await anHourLater();
  expect(subjects()).toEqual(['Due in 7 days: Fire safety']);
  for (const part of ['text/plain', 'text/html']) {
    expect(catcher.mails[0].parts[part]).toContain(`${ORIGIN}/courses/${course}`);
  }
  expect(logged).toContainEqual({
    ...{ level: 'info', msg: 'reminders added to the queue' },
    ...{ organisationId: world.org, reminders: 1 },
  });
});

it('sends one email about two courses, also with two servers', async () => {
  await give('Fire safety', 7);
  await give('First aid', 1);
  await Promise.all([anHourLater(), look()]);
  await look();
  expect(subjects()).toEqual(['You have 2 courses due soon']);
  const text = catcher.mails[0].parts['text/plain'];
  expect(text.indexOf('First aid')).toBeLessThan(text.indexOf('Fire safety'));
});

it('sends one automatic weekly email and records the result without the team details', async () => {
  const { db, org: organisationId } = world;
  const email = 'manager@example.test';
  const userId = await seedPerson(db, organisationId, { email, status: 'active' });
  const orgUnitId = await seedUnit(db, organisationId);
  await db
    .insert(schema.roleAssignments)
    .values({ organisationId, orgUnitId, userId, role: 'manager' });
  await db.insert(schema.orgUnitMembers).values({ organisationId, orgUnitId, userId: learner.id });
  const both = { ...ON, managers: true, was: ON };
  expect((await admin.call('put', '/admin/reminders', both)).status).toBe(200);
  await give('Fire safety', 7);
  await db.update(enrolments).set({ dueAt: sql`now() - interval '30 days'` });
  await db.update(dueReminderSettings).set({
    managersSince: sql`now() - interval '14 days'`,
    lookedAt: sql`now() - interval '8 days'`,
  });
  await look();
  await anHourLater();
  expect(catcher.mails).toMatchObject([
    {
      recipients: [email],
      subject: '1 person on your teams is late',
      autoSubmitted: 'auto-generated',
    },
  ]);
  const { parts } = catcher.mails[0];
  expect(parts['text/plain']).toContain('Fire safety · 30 days late');
  expect(parts['text/html']).toMatch(/>Fire safety<\/td><td[^>]*>30&nbsp;days<\/td>/);
  expect(logged).toEqual([
    { level: 'info', msg: 'reminders added to the queue', organisationId, reminders: 1 },
    { level: 'info', msg: 'email sent', kind: 'team_late', personId: userId },
  ]);
});

it('sends nothing once it is completed, or turned off', async () => {
  await give('Fire safety', 7);
  await world.db.update(enrolments).set({ completedAt: new Date() });
  await anHourLater();
  await give('First aid', 7);
  await admin.call('put', '/admin/reminders', { ...ON, enabled: false });
  await anHourLater();
  expect(catcher.mails).toEqual([]);
});

it('says that it failed, for all or for one company, and is there for the next look', async () => {
  await give('Fire safety', 7);
  await world.db.update(dueReminderSettings).set({ lookedAt: sql`now() - interval '1 hour'` });
  const fail = () => Promise.reject(new Error('gone'));
  const without = (name: 'execute' | 'transaction') =>
    new Proxy(world.db, {
      get: (db, asked) => (asked === name ? fail : (Reflect.get(db, asked) as unknown)),
    });
  const log = (entry: LogEntry) => void logged.push(entry);
  await fillReminders({ db: without('execute'), log }, new AbortController().signal);
  await fillReminders({ db: without('transaction'), log }, new AbortController().signal);
  const failure = { level: 'error', msg: 'due dates not looked at' };
  expect(logged).toMatchObject([failure, { ...failure, organisationId: world.org }]);
  await look();
  expect(catcher.mails).toHaveLength(1);
});
