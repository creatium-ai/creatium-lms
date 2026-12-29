import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { mailQueue, organisations } from '../../schema.js';
import {
  emailFailed,
  emailSent,
  endOverdueEmails,
  putBackEmails,
  takeEmail,
  type TakenEmail,
} from '../index.js';

const kind = 'own_sign_in';
const later = new Date(Date.now() + 60 * 60_000);
let t: OpenTestDb;
let organisationId: string;
let userId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
  userId = await seedPerson(t.db, organisationId, { status: 'active' });
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
});

const queue = (key: string, values: Partial<typeof mailQueue.$inferInsert> = {}) =>
  t.db.insert(mailQueue).values({ organisationId, userId, kind, key, ...values });
const take = () => takeEmail(t.db, { kinds: [kind], retries: false });

async function keys({ claim }: TakenEmail) {
  const rows = await t.db
    .select({ key: mailQueue.key })
    .from(mailQueue)
    .where(eq(mailQueue.claim, claim))
    .orderBy(mailQueue.key);
  return rows.map((row) => row.key);
}

it('gives two workers just the oldest sign-in change until that email is sent', async () => {
  await queue('second', { createdAt: new Date(2), sendAt: new Date(0) });
  await queue('first', { createdAt: new Date(1), sendAt: new Date(1) });
  const taken = (await Promise.all([take(), take()])).filter((email) => email !== undefined);
  expect(taken).toHaveLength(1);
  expect(await keys(taken[0])).toEqual(['first']);
  await emailSent(t.db, taken[0]);
  const second = (await take())!;
  expect(await keys(second)).toEqual(['second']);
  await emailSent(t.db, second);
  expect(await take()).toBeUndefined();
});

it('uses the row ID to order sign-in changes made at the same time', async () => {
  const createdAt = new Date(0);
  await queue('second', {
    id: '00000000-0000-0000-0000-000000000002',
    createdAt,
    sendAt: createdAt,
  });
  await queue('first', { id: '00000000-0000-0000-0000-000000000001', createdAt });
  expect(await keys((await take())!)).toEqual(['first']);
});

it('keeps a new sign-in change behind a retry even when new mail goes first', async () => {
  await queue('first', { createdAt: new Date(0) });
  await emailFailed(t.db, (await take())!, { is: 'later', failure: 'ETIMEDOUT' });
  await queue('second');
  expect(await take()).toBeUndefined();
  await t.db
    .update(mailQueue)
    .set({ sendAt: new Date(0) })
    .where(eq(mailQueue.key, 'first'));
  const retry = (await take())!;
  expect(await keys(retry)).toEqual(['first']);
  await emailSent(t.db, retry);
  expect(await keys((await take())!)).toEqual(['second']);
});

it('keeps a change behind an earlier one that is not due yet, and holds up nobody else', async () => {
  await queue('first', { createdAt: new Date(0), sendAt: later });
  await queue('second');
  expect(await take()).toBeUndefined();
  const other = await seedPerson(t.db, organisationId, { status: 'active' });
  await queue('other', { userId: other });
  expect(await take()).toMatchObject({ userId: other });
});

it('keeps the changes to one account in order, also those made in another company', async () => {
  const externalId = 'one-account';
  const [here, there] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  const active = { status: 'active', externalId } as const;
  const place = { organisationId: here, userId: await seedPerson(t.db, here, active) };
  const elsewhere = { organisationId: there, userId: await seedPerson(t.db, there, active) };
  await queue('first', { ...place, createdAt: new Date(1) });
  await emailFailed(t.db, (await take())!, { is: 'later', failure: 'ETIMEDOUT' });
  await queue('second', { ...elsewhere, createdAt: new Date(2) });
  // Somebody who never signed in has no account to share.
  await queue('other');
  expect(await keys((await take())!)).toEqual(['other']);
  expect(await take()).toBeUndefined();
  // Only a change to the sign-in is about the account.
  await queue('course', { ...elsewhere, kind: 'course_assigned' });
  expect(await takeEmail(t.db, { kinds: ['course_assigned'] })).toBeDefined();
  await t.db
    .update(mailQueue)
    .set({ sendAt: new Date(0) })
    .where(eq(mailQueue.key, 'first'));
  const retry = (await take())!;
  expect(await keys(retry)).toEqual(['first']);
  expect(await take()).toBeUndefined();
  await emailSent(t.db, retry);
  expect(await keys((await take())!)).toEqual(['second']);
});

// Else whoever takes over an account could keep its owner from hearing of it.
it.each(['deactivated', 'closed'])(
  'still goes out when %s long ago, unlike others',
  async (what) => {
    const org = await seedOrganisation(t.db);
    const long = new Date(Date.now() - 48 * 60 * 60_000);
    const gone = what === 'deactivated';
    const who = await seedPerson(
      t.db,
      org,
      gone ? { status: 'deactivated', deactivatedAt: long } : { status: 'active' },
    );
    if (!gone) {
      await t.db.update(organisations).set({ closedAt: long }).where(eq(organisations.id, org));
    }
    const place = { organisationId: org, userId: who };
    // As an older server leaves it, which holds back every kind.
    await queue('change', { ...place, held: true });
    await queue('course', { ...place, kind: 'course_assigned' });
    const kinds = [kind, 'course_assigned'];
    const failure = what.toUpperCase();
    expect(await endOverdueEmails(t.db, kinds)).toMatchObject([
      { kind: 'course_assigned', failure },
    ]);
    const taken = (await takeEmail(t.db, { kinds }))!;
    expect(await keys(taken)).toEqual(['change']);
    await putBackEmails(t.db, taken);
    expect(await keys(taken)).toEqual(['change']);
  },
);

it.each(['course_assigned', 'course_due'])(
  'still groups %s rows for someone with a sign-in email on the way',
  async (courseKind) => {
    await queue('sign-in');
    expect(await take()).toBeDefined();
    await queue('one', { kind: courseKind });
    await queue('two', { kind: courseKind, sendAt: later });
    const email = await takeEmail(t.db, { kinds: [courseKind] });
    expect(await keys(email!)).toEqual(['one', 'two']);
  },
);
