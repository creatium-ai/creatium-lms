import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { auditAbout, seedSignedIn } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { endGoogleLink, linkGoogle } from '../../google-accounts.js';
import { takeEmail } from '../../mail-queue/index.js';
import { mailQueue, organisations, users } from '../../schema.js';
import { changeOwnSignIn, noteTwoStepOn, recordFirstPassword } from '../own-sign-in.js';
import { readOwnSignInLetter } from '../index.js';

let t: OpenTestDb;
let organisationId: string;
let id: string;
const owner = () => ({ id, organisationId, requestId: 'one-request' });
const password = () => changeOwnSignIn(t.db, owner(), 'person.password_changed', async () => {});
const rows = () => t.db.select().from(mailQueue);
const take = async () => {
  const taken = await takeEmail(t.db, { kinds: ['own_sign_in'] });
  expect(taken).toBeDefined();
  return taken!;
};

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  organisationId = await seedOrganisation(t.db);
  id = await seedSignedIn(t.db, organisationId, { email: 'before@example.test' });
});

it('keeps a change per save, even for the same action and request id, with no address', async () => {
  expect(await Promise.all([password(), password()])).toEqual([true, true]);
  const waiting = await rows();
  expect(waiting).toHaveLength(2);
  expect(new Set(waiting.map((row) => row.key)).size).toBe(2);
  expect(JSON.stringify(waiting)).not.toContain('@');
  expect(await auditAbout(t.db, id)).toHaveLength(2);
});

it('is written from the change that was taken, in the company where it was made', async () => {
  // The same account in another company, with an address of its own there.
  const [{ externalId }] = await t.db.select().from(users).where(eq(users.id, id));
  await t.db.update(users).set({ externalId: null }).where(eq(users.id, id));
  await seedSignedIn(t.db, await seedOrganisation(t.db), { externalId, email: 'x@example.test' });
  const company = { name: 'Our school', slug: 'our-school' };
  await t.db.update(organisations).set(company).where(eq(organisations.id, organisationId));
  await password();
  const taken = await take();
  expect(await readOwnSignInLetter(t.db, taken)).toEqual({
    to: 'before@example.test',
    company,
    action: 'person.password_changed',
    changedAt: (await rows())[0].createdAt,
  });
  expect(await readOwnSignInLetter(t.db, { ...taken, claim: randomUUID() })).toBeUndefined();
});

it('has the time when the change was done, not when it began', async () => {
  let done = 0;
  await changeOwnSignIn(t.db, owner(), 'person.password_changed', async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    done = Date.now();
  });
  expect((await rows())[0].createdAt.getTime()).toBeGreaterThanOrEqual(done);
});

it('tells of one authenticator once and uses the time it was set up', async () => {
  const since = new Date(Date.now() - 3_600_000);
  const note = () => noteTwoStepOn(t.db, owner(), since);
  expect((await Promise.all([note(), note()])).sort()).toEqual([false, true]);
  expect(await rows()).toHaveLength(1);
  expect(await readOwnSignInLetter(t.db, await take())).toMatchObject({
    action: 'person.two_step_on',
    changedAt: since,
  });
});

it('tells of it once when the clock of the sign-in server is ahead', async () => {
  const since = new Date(Date.now() + 60_000);
  const note = () => noteTwoStepOn(t.db, owner(), since);
  expect([await note(), await note()]).toEqual([true, false]);
  expect(await rows()).toHaveLength(1);
});

it('queues a Google disconnect only once', async () => {
  const subject = 'the-account';
  await t.db.update(users).set({ externalId: subject }).where(eq(users.id, id));
  await linkGoogle(t.db, { subject, googleId: 'linked', email: 'before@example.test' });
  const end = () => endGoogleLink(t.db, owner(), subject);
  expect((await Promise.all([end(), end()])).sort()).toEqual([false, true]);
  expect(await rows()).toHaveLength(1);
  expect(await readOwnSignInLetter(t.db, await take())).toMatchObject({
    action: 'person.google_unlinked',
  });
});

it('queues nothing for a refused change or a first password chosen from an invite', async () => {
  const refuse = async () => {
    throw new Error('refused');
  };
  await expect(changeOwnSignIn(t.db, owner(), 'person.password_created', refuse)).rejects.toThrow(
    'refused',
  );
  expect(await auditAbout(t.db, id)).toEqual([]);
  await t.db.transaction((tx) =>
    recordFirstPassword(tx, { personId: id, organisationId }, async () => ({ ok: true })),
  );
  expect(await rows()).toEqual([]);
});

it('keeps the change and audit when only the queue insert fails', async () => {
  const noticeFailed = vi.fn();
  const change = vi.fn(async () => {});
  await t.db.execute(
    sql`alter table mail_queue add constraint refuse_notice check (kind <> 'own_sign_in')`,
  );
  try {
    expect(
      await changeOwnSignIn(t.db, { ...owner(), noticeFailed }, 'person.two_step_off', change),
    ).toBe(true);
    expect(change).toHaveBeenCalledOnce();
    expect(noticeFailed).toHaveBeenCalledWith('person.two_step_off');
    expect(await auditAbout(t.db, id)).toMatchObject([{ action: 'person.two_step_off' }]);
    expect(await rows()).toEqual([]);
  } finally {
    await t.db.execute(sql`alter table mail_queue drop constraint refuse_notice`);
  }
});
