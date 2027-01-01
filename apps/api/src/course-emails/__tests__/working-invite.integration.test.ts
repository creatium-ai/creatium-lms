import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { silentLog } from '../../http/request-context.js';
import { startCatcher, type Catcher } from '../../mail/__tests__/catcher.js';
import { smtpMailer, type SmtpMailer } from '../../mail/smtp.js';
import { lookAtMailQueue } from '../../mail-queue/start.js';
import { queueMail } from '../../mail-queue/writers.js';

// From an invite to a mistyped address, through the API, to what arrives at the right one.
const ORIGIN = 'https://learn.example.test';
const DAYS = { daysBefore: [7, 1], daysAfter: [1, 7] };
const { dueReminderSettings, enrolments, mailQueue } = schema;

let catcher: Catcher;
let mailer: SmtpMailer;
let world: World;
let admin: Actor;

beforeAll(async () => {
  catcher = await startCatcher();
  mailer = smtpMailer({ host: '127.0.0.1', port: catcher.port, secure: false, from: 'a@lms.test' });
  world = await openWorld({ invites: { mailer, webOrigin: ORIGIN } });
  admin = await world.actor(['it_admin']);
  const on = [
    await admin.call('put', '/admin/course-emails', { enabled: true }),
    await admin.call('put', '/admin/reminders', {
      enabled: true,
      managers: false,
      completions: false,
      ...DAYS,
    }),
  ];
  expect(on.map(({ status }) => status)).toEqual([200, 200]);
});
afterAll(async () => {
  mailer.close();
  await catcher.close();
  await world.close();
});

/** The ten minutes and the hour between two looks at the due dates go by. Then all mail goes out. */
async function lookLater(): Promise<string[]> {
  const { db } = world;
  await db.update(mailQueue).set({ sendAt: sql`${mailQueue.sendAt} - interval '10 minutes'` });
  await db.update(dueReminderSettings).set({ lookedAt: sql`now() - interval '61 minutes'` });
  const queue = { db, log: silentLog, ...queueMail(mailer, ORIGIN) };
  await lookAtMailQueue(queue, new AbortController().signal);
  await lookAtMailQueue(queue, new AbortController().signal);
  return arrived();
}
const arrived = () =>
  catcher.mails
    .splice(0)
    .map(({ recipients, subject }) => `${recipients.join()}: ${subject}`)
    .sort();

it('mails about courses follow the invite to the address that was put right', async () => {
  const invited = await admin.call('post', '/invites', { emails: ['mistyped@people.test'] });
  const { personId } = (invited.body as { results: { personId: string }[] }).results[0];
  const [kept, lost] = [
    await seedCourse(world.db, world.org, { title: 'First aid' }),
    await seedCourse(world.db, world.org, { title: 'Fire safety' }),
  ];
  for (const course of [kept, lost]) {
    await admin.call('put', `/courses/${course}/enrolments/${personId}`, {});
  }
  const tomorrow = new Date(Date.now() + 86_400_000);
  tomorrow.setUTCHours(23, 59, 59, 0);
  await world.db.update(enrolments).set({ dueAt: tomorrow }).where(eq(enrolments.courseId, kept));
  await admin.call('patch', `/people/${personId}`, { email: 'right@people.test' });
  catcher.mails.length = 0;

  expect(await lookLater()).toEqual([]);

  // What is not true any more by the time of the new invite is not told.
  await admin.call('delete', `/courses/${lost}/enrolments/${personId}`);
  expect((await admin.call('post', `/people/${personId}/invite/resend`, {})).status).toBe(200);
  expect(arrived()).toEqual([
    expect.stringMatching(/^right@people\.test: You've been invited to join/),
  ]);

  expect(await lookLater()).toEqual([
    'right@people.test: Due tomorrow: First aid',
    'right@people.test: You have a new course: First aid',
  ]);
  expect(await lookLater()).toEqual([]);
});
