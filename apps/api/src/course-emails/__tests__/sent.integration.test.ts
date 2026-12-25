import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { silentLog } from '../../http/request-context.js';
import { startCatcher, type Catcher } from '../../mail/__tests__/catcher.js';
import { smtpMailer, type SmtpMailer } from '../../mail/smtp.js';
import { lookAtMailQueue } from '../../mail-queue/start.js';
import { queueMail } from '../../mail-queue/writers.js';

// From an admin who gives a course, through the API, to the email at a real mail server.
const ORIGIN = 'https://learn.example.test';
const { courses, mailQueue, mailQueueTurn, organisations, users } = schema;

let catcher: Catcher;
let mailer: SmtpMailer;
let world: World;
let admin: Actor;
let learner: Actor;

const mailerAt = (port: number) =>
  smtpMailer({ host: '127.0.0.1', port, secure: false, from: 'no-reply@lms.test' });

beforeAll(async () => {
  catcher = await startCatcher();
  mailer = mailerAt(catcher.port);
  world = await openWorld({ invites: { mailer, webOrigin: ORIGIN } });
  admin = await world.actor(['it_admin']);
  expect((await admin.call('put', '/admin/course-emails', { enabled: true })).status).toBe(200);
});
afterAll(async () => {
  mailer.close();
  await catcher.close();
  await world.close();
});
beforeEach(async () => {
  catcher.mails.length = 0;
  await world.db.delete(mailQueue);
  await world.db.delete(mailQueueTurn);
  learner = await world.actor();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const look = (using = mailer) =>
  lookAtMailQueue(
    { db: world.db, log: silentLog, ...queueMail(using, ORIGIN) },
    new AbortController().signal,
  );
const minutesGoBy = async (minutes: number) => {
  const ago = sql`make_interval(mins => ${minutes})`;
  await world.db.update(mailQueue).set({ sendAt: sql`${mailQueue.sendAt} - ${ago}` });
  await world.db
    .update(mailQueueTurn)
    .set({ pausedUntil: sql`${mailQueueTurn.pausedUntil} - ${ago}` });
};

/** The course, given by the admin through the API. */
const give = async (title: string): Promise<string> => {
  const course = await seedCourse(world.db, world.org, { title });
  const path = `/courses/${course}/enrolments/${learner.id}`;
  expect((await admin.call('put', path, {})).status).toBeLessThan(300);
  return course;
};

it('goes to the learner after ten minutes, once, with a link that opens the course', async () => {
  const course = await give('Fire safety');
  await look();
  expect(catcher.mails).toEqual([]);
  await minutesGoBy(10);
  await look();
  await look();
  expect(catcher.mails).toHaveLength(1);
  const [mail] = catcher.mails;
  expect(mail.subject).toBe('You have a new course: Fire safety');
  const [person] = await world.db.select().from(users).where(eq(users.id, learner.id));
  expect(mail.recipients).toEqual([person.email]);
  for (const part of ['text/plain', 'text/html']) {
    expect(mail.parts[part]).toContain(`${ORIGIN}/courses/${course}`);
  }
});

it('names five courses given together in one email', async () => {
  const titles = ['One', 'Two', 'Three', 'Four', 'Five'].map((name) => `Course ${name}`);
  for (const title of titles) {
    await give(title);
  }
  await minutesGoBy(10);
  await Promise.all([look(), look()]);
  expect(catcher.mails.map(({ subject }) => subject)).toEqual(['You have 5 new courses']);
  for (const title of titles) {
    expect(catcher.mails[0].parts['text/plain']).toContain(title);
  }
});

it('leaves out a course unpublished at the last moment, and sends it once it is back', async () => {
  const [gone] = [await give('Gone'), await give('Stays')];
  const publish = (published: boolean) =>
    world.db.update(courses).set({ published }).where(eq(courses.id, gone));
  await minutesGoBy(10);
  const { writers, ...queue } = queueMail(mailer, ORIGIN);
  const late = Object.entries(writers).map(([kind, write]) => {
    const unpublishFirst: typeof write = async (db, email) => {
      await publish(false);
      return write(db, email);
    };
    return [kind, unpublishFirst] as const;
  });
  const setup = { db: world.db, log: silentLog, ...queue, writers: Object.fromEntries(late) };
  await lookAtMailQueue(setup, new AbortController().signal);
  await look();
  const subjects = () => catcher.mails.map(({ subject }) => subject);
  expect(subjects()).toEqual(['You have a new course: Stays']);
  await publish(true);
  await look();
  await look();
  expect(subjects()).toEqual(['You have a new course: Stays', 'You have a new course: Gone']);
});

it('arrives after the mail server was down', async () => {
  await give('Patience');
  await minutesGoBy(10);
  const down = await startCatcher();
  const unreachable = mailerAt(down.port);
  await down.close();
  for (let minute = 0; minute < 10; minute += 1) {
    await look(unreachable);
    await minutesGoBy(1);
  }
  unreachable.close();
  expect(catcher.mails).toEqual([]);
  // Tried right away and after 1 and 6 minutes, so the next time is 15 minutes later.
  await minutesGoBy(11);
  await look();
  await look();
  expect(catcher.mails.map(({ subject }) => subject)).toEqual(['You have a new course: Patience']);
});

it('leads to the address of the company, where companies have one', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  const ofCompany = eq(organisations.id, world.org);
  await world.db.update(organisations).set({ slug: 'harbor' }).where(ofCompany);
  const course = await give('Hygiene');
  await minutesGoBy(10);
  await look();
  expect(catcher.mails[0].parts['text/plain']).toContain(`${ORIGIN}/harbor/courses/${course}`);
});

it('gives up when the LMS has no web address, instead of sending it all months later', async () => {
  await give('Links');
  await minutesGoBy(10);
  const { mailer: none, writers } = queueMail(mailer, undefined);
  const without = { db: world.db, log: silentLog, mailer: none, writers };
  await lookAtMailQueue(without, new AbortController().signal);
  const [row] = await world.db.select().from(mailQueue);
  expect(row).toMatchObject({ state: 'waiting', failure: 'NO_MAIL_SERVER' });
  expect(row.giveUpAt).not.toBeNull();
  expect(catcher.mails).toEqual([]);
});
