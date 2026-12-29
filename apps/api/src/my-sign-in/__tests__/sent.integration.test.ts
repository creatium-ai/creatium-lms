import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_DUE, linkGoogle, schema } from '@open-lms/db';
import {
  changeCompany,
  changeUser,
  openInviteWorld,
  WEB,
  type InviteWorld,
} from '../../__tests__/invites.js';
import { keepSignIn } from '../../auth/signed-in-at.js';
import { type OwnAccounts } from '../../invites/accounts.js';
import { attemptCap } from '../../invites/attempts.js';
import { ownAccounts } from '../../sign-in-accounts/own.js';
import { disconnectGoogle, readMine, savePassword, turnOffTwoStep } from '../service.js';
import { type LogEntry } from '../../http/request-context.js';
import { fakeMailer, noMailer, type Mailer } from '../../mail/mailer.js';
import { lookAtMailQueue } from '../../mail-queue/start.js';
import { queueMail } from '../../mail-queue/writers.js';

const { mailQueue, mailQueueTurn } = schema;
const brand = { slug: 'north', color: '#123456', logo: crypto.randomUUID() };
const go = new AbortController().signal;
const rows = () => w.t.db.select().from(mailQueue);
let w: InviteWorld;
let id: string;
const subject = 'own-account';
const since = Date.now() - 3_600_000;
const own: OwnAccounts = {
  look: async () => ({ password: true, managedHere: true, twoStepSince: since }),
  setPassword: async () => ({ ok: true }),
  turnOffTwoStep: async () => true,
  askForCode: async () => {},
  tiedTo: async () => [],
};
const deps = () => ({ db: () => w.t.db, own, changes: attemptCap({ most: 5, windowMs: 60_000 }) });
const me = () => ({ principal: w.manager, requestId: 'request', log });
const password = () => savePassword(deps(), me(), 'a sample passphrase');
const log = (entry: LogEntry) => void w.logged.push(entry);
const look = (mailer: Mailer, origin: string | undefined) =>
  lookAtMailQueue({ db: w.t.db, log, ...queueMail(mailer, origin) }, go);
const due = async () => {
  await w.t.db.update(mailQueueTurn).set({ pausedUntil: new Date(0) });
  await w.t.db.update(mailQueue).set({ sendAt: new Date(0) });
};

beforeAll(async () => {
  w = await openInviteWorld();
  await changeCompany(w, brand);
});
afterAll(() => w.close());
beforeEach(async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  keepSignIn(w.manager, { subject, authTime: Date.now() / 1000, emailVerified: true }, true);
  await w.t.db.delete(mailQueue);
  await w.t.db.delete(mailQueueTurn);
  w.logged.length = 0;
  id = w.manager.id;
  const active = { status: 'active', deactivatedAt: null } as const;
  await changeUser(w, id, { ...active, externalId: subject, email: w.manager.email });
});
afterEach(() => vi.unstubAllEnvs());

it('retries in order across workers with the time of the change', async () => {
  await Promise.all([readMine(deps(), me()), readMine(deps(), me())]);
  const down = fakeMailer(() => ({ outcome: 'failed', reason: 'ECONNECTION' }));
  await look(down, WEB);
  expect(down.sent).toHaveLength(1);
  expect(w.logged).toContainEqual(expect.objectContaining({ msg: 'emails paused', minutes: 1 }));
  await password();
  const to = w.manager.email;
  const back = fakeMailer();
  await look(back, WEB);
  expect(back.sent).toEqual([]);
  await due();
  await Promise.all([look(back, WEB), look(back, WEB)]);
  await look(back, WEB);
  const suffix = ` for the ${w.orgName} learning platform`;
  expect(back.sent).toMatchObject([
    { to, subject: 'Two-step sign-in is on' + suffix },
    { to, subject: 'Your password was changed' + suffix },
  ]);
  for (const part of [back.sent[0].html, back.sent[0].text]) {
    expect(part).toContain(new Date(since).toISOString().slice(11, 19) + ' UTC');
  }
  for (const mail of back.sent) {
    expect(mail.html).toContain(
      `${WEB}/learner-api/companies/${brand.slug}/mail-logo?v=${brand.logo}`,
    );
    expect(mail.html).toContain(brand.color);
    expect(mail.html).not.toMatch(/href=|<a\b/i);
  }
  expect(JSON.stringify([w.logged, await rows()])).not.toContain('@');
});

it('sends a password addition without a web address and leaves reminders waiting', async () => {
  const mailer = fakeMailer();
  const lookBefore = async () => ({ password: false, managedHere: true });
  await savePassword({ ...deps(), own: { ...own, look: lookBefore } }, me(), 'a sample passphrase');
  await w.t.db.insert(mailQueue).values({
    userId: id,
    organisationId: w.org,
    key: 'reminder',
    kind: COURSE_DUE,
  });
  await look(mailer, undefined);
  expect(mailer.sent).toHaveLength(1);
  expect(mailer.sent[0].subject).toContain('A password was added to your account');
  expect(mailer.sent[0].subject).toContain(w.orgName);
  expect(mailer.sent[0].html).not.toMatch(/<img|href=/i);
  const reminders = await rows().where(eq(mailQueue.kind, COURSE_DUE));
  expect(reminders).toMatchObject([{ state: 'waiting', tries: 0, failure: 'NO_WEB_ADDRESS' }]);
});

it('still warns the owner who was deactivated before it went out', async () => {
  await password();
  const status = { status: 'deactivated', deactivatedAt: new Date(0) } as const;
  await changeUser(w, id, status);
  const mailer = fakeMailer();
  await look(mailer, WEB);
  expect(mailer.sent).toMatchObject([{ to: w.manager.email }]);
  expect(JSON.stringify(w.logged)).not.toContain('@');
});

it('waits for mail setup but never repeats a notice that may have arrived', async () => {
  await password();
  await look(noMailer, WEB);
  expect(await rows()).toMatchObject([{ tries: 0, failure: 'NO_MAIL_SERVER' }]);
  const unsure = fakeMailer(() => ({ outcome: 'failed', reason: 'DEADLINE', unsure: true }));
  await look(unsure, WEB);
  expect(unsure.sent).toHaveLength(1);
  await due();
  const back = fakeMailer();
  await look(back, WEB);
  expect(back.sent).toEqual([]);
  expect(await rows()).toMatchObject([{ state: 'unsure' }]);
  expect(JSON.stringify(w.logged)).not.toContain('@');
});

it('queues a separate notice for each real change without a mailer in the request', async () => {
  await linkGoogle(w.t.db, { subject, googleId: 'linked', email: w.manager.email });
  // Both requests saw the authenticator, but only one can remove it.
  let present = true;
  const accounts = ownAccounts(async ({ method, path }) => {
    if (method === 'DELETE') {
      present = false;
      return { status: 204, body: undefined };
    }
    const credentials = present ? [{ type: 'otp', id: 'one' }] : [];
    return { status: 200, body: path.endsWith('/credentials') ? credentials : [] };
  }, 'admin');
  const change = () => turnOffTwoStep({ ...deps(), own: { ...accounts, look: own.look } }, me());
  const results = await Promise.allSettled([change(), change()]);
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  expect(results).toContainEqual({
    status: 'rejected',
    reason: expect.objectContaining({ code: 'conflict' }),
  });
  await Promise.all([disconnectGoogle(deps(), me()), disconnectGoogle(deps(), me())]);
  const mailer = fakeMailer();
  await look(mailer, WEB);
  expect(mailer.sent.map((mail) => mail.subject)).toEqual([
    expect.stringContaining('Two-step sign-in is off'),
    expect.stringContaining('Google was disconnected'),
  ]);
});

it('logs a failed queue write without the address and returns the successful change', async () => {
  await w.t.db.execute(
    sql`alter table mail_queue add constraint refuse_notice check (kind <> 'own_sign_in')`,
  );
  try {
    expect(await password()).toMatchObject({ password: { set: true } });
    expect(w.logged).toContainEqual({
      level: 'error',
      msg: 'own sign-in: notice not queued',
      action: 'person.password_changed',
    });
    expect(JSON.stringify(w.logged)).not.toContain('@');
  } finally {
    await w.t.db.execute(sql`alter table mail_queue drop constraint refuse_notice`);
  }
});
