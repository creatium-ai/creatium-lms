import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import { expireLiveInvite } from '../../invites/end.js';
import { emailSent, endOverdueEmails } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { readCourseLetter } from '../letter.js';
import { COURSE_ASSIGNED } from '../settings.js';
import { companyWithEmails, give, next, tenMinutesLater } from './world.js';

const { mailQueue, personInvites, users } = schema;

let t: OpenTestDb;
let org: string;
let someone: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  ({ org } = await companyWithEmails(t.db));
  someone = await seedPerson(t.db, org, { status: 'invited' });
  await t.db.insert(personInvites).values({
    ...{ organisationId: org, userId: someone, tokenHash: '' },
    ...freshLink(),
  });
  await give(t.db, org, someone);
  await tenMinutesLater(t.db, org);
});

let links = 0;
/** What a link that was just mailed leaves in the row of the invite. */
function freshLink() {
  links += 1;
  return {
    tokenHash: links.toString(16).padStart(64, '0'),
    expiresAt: new Date(Date.now() + 7 * 86_400_000),
    lastMailOutcome: 'sent' as const,
  };
}
const change = (values: Partial<typeof personInvites.$inferInsert> | { expiresAt: unknown }) =>
  t.db
    .update(personInvites)
    .set(values as Partial<typeof personInvites.$inferInsert>)
    .where(eq(personInvites.userId, someone));
const runOut = () => change({ expiresAt: sql`now() - interval '1 second'` });

const sendAll = async (): Promise<string[]> => {
  const people: string[] = [];
  await endOverdueEmails(t.db, [COURSE_ASSIGNED]);
  for (let email = await next(t.db); email; email = await next(t.db)) {
    people.push(email.userId);
    await emailSent(t.db, email);
  }
  return people;
};

it('goes out while the link in the invite works', async () => {
  expect(await sendAll()).toEqual([someone]);
});

it('waits once the invite ran out, and goes out once after a new one', async () => {
  await runOut();
  expect(await sendAll()).toEqual([]);
  await change(freshLink());
  expect(await sendAll()).toEqual([someone]);
  expect(await sendAll()).toEqual([]);
});

it('waits after the address was changed, until the new one has an invite', async () => {
  await t.db.transaction((tx) => expireLiveInvite(tx, someone, ['email']));
  expect(await sendAll()).toEqual([]);
  // The new link was made, and its email is on its way.
  await change({ ...freshLink(), lastMailOutcome: null });
  expect(await sendAll()).toEqual([]);
  await change({ lastMailOutcome: 'sent' });
  expect(await sendAll()).toEqual([someone]);
});

it('waits also when the invite runs out right before sending', async () => {
  const taken = (await next(t.db))!;
  await runOut();
  expect(await readCourseLetter(t.db, taken)).toBeUndefined();
  expect(await t.db.select().from(mailQueue)).toMatchObject([{ state: 'waiting', held: true }]);
});

it('goes out for somebody who came in another way, and for whoever signed in already', async () => {
  await runOut();
  await sendAll();
  await t.db.update(users).set({ status: 'active' }).where(eq(users.id, someone));
  expect(await sendAll()).toEqual([someone]);
});
