import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { changeOwnSignIn, schema, type OwnSignInAction } from '@open-lms/db';
import { openInviteWorld, WEB, type InviteWorld } from '../../__tests__/invites.js';
import { startCatcher } from '../../mail/__tests__/catcher.js';
import { smtpMailer } from '../../mail/smtp.js';
import { startMailQueue } from '../../mail-queue/start.js';
import { queueMail } from '../../mail-queue/writers.js';

// A real mail server that is down when the changes are made, and an API that starts anew meanwhile.
const { mailQueue, mailQueueTurn } = schema;
const SMTP = { host: '127.0.0.1', secure: false, from: 'no-reply@lms.test' };
let w: InviteWorld;

beforeAll(async () => {
  w = await openInviteWorld();
});
afterAll(() => w.close());

/** One API server, from its start until it stopped. It looks at the queue as it starts. */
async function runApi(port: number): Promise<void> {
  const mailer = smtpMailer({ ...SMTP, port });
  const log = (entry: (typeof w.logged)[number]) => void w.logged.push(entry);
  const stop = startMailQueue({ db: w.t.db, log, ...queueMail(mailer, WEB) });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await stop();
  mailer.close();
}

const change = async (action: OwnSignInAction) => {
  const { id, organisationId } = w.manager;
  const actor = { id, organisationId, requestId: 'request' };
  expect(await changeOwnSignIn(w.t.db, actor, action, async () => {})).toBe(true);
};

it('keeps both changes while the mail server is down, and sends each once when it is up', async () => {
  const { port, close } = await startCatcher();
  await close();
  await change('person.password_changed');
  await runApi(port);
  const [first] = await w.t.db.select().from(mailQueue);
  expect(first).toMatchObject({ state: 'waiting', tries: 1 });
  expect(w.logged.map(({ msg }) => msg)).toEqual(['email not sent yet', 'emails paused']);
  await change('person.two_step_off');

  // An hour goes by.
  const ago = (column: unknown) => sql`${column} - interval '1 hour'`;
  const { sendAt, createdAt } = mailQueue;
  await w.t.db.update(mailQueue).set({ sendAt: ago(sendAt), createdAt: ago(createdAt) });
  await w.t.db.update(mailQueueTurn).set({ pausedUntil: ago(mailQueueTurn.pausedUntil) });
  const catcher = await startCatcher(port);
  await runApi(port);
  await runApi(port);
  await catcher.close();

  expect(catcher.mails.map(({ subject }) => subject)).toEqual([
    `Your password was changed for the ${w.orgName} learning platform`,
    `Two-step sign-in is off for the ${w.orgName} learning platform`,
  ]);
  const [mail] = catcher.mails;
  expect(mail.recipients).toEqual([w.manager.email]);
  expect(mail.autoSubmitted).toBe('auto-generated');
  const [{ at }] = await w.t.db
    .select({ at: createdAt })
    .from(mailQueue)
    .where(eq(mailQueue.id, first.id));
  for (const part of Object.values(mail.parts)) {
    expect(part).toContain(`${at.toISOString().slice(11, 19)} UTC`);
    expect(part).not.toMatch(/https?:|<a\b/);
  }
  expect(JSON.stringify(w.logged)).not.toContain('@');
});
