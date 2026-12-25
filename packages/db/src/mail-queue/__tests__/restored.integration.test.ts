import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { endRestoredEmails, takeEmail } from '../index.js';
import { mailQueue, mailQueueLook } from '../../schema.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';

let t: OpenTestDb;
let someone: string;
let waiting: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(mailQueueLook);
  const organisationId = await seedOrganisation(t.db);
  someone = await seedPerson(t.db, organisationId, { status: 'active' });
  const row = { organisationId, userId: someone, kind: 'news', key: 'one' };
  [{ id: waiting }] = await t.db.insert(mailQueue).values(row).returning();
});

const look = () => endRestoredEmails(t.db);
const rowOf = async () => (await t.db.select().from(mailQueue).where(eq(mailQueue.id, waiting)))[0];
const lastLook = (ago: string) =>
  t.db.update(mailQueueLook).set({
    lookedAt: sql`now() - ${ago}::interval`,
    writtenBy: sql`pg_current_xact_id()::xid::text`,
  });

it('changes nothing from one look to the next, nor at the very first', async () => {
  expect(await look()).toEqual([]);
  expect(await look()).toEqual([]);
  await lastLook('23 hours');
  expect(await look()).toEqual([]);
  expect(await rowOf()).toMatchObject({ state: 'waiting' });
  expect(await t.db.select().from(mailQueueLook)).toHaveLength(1);
});

it('sends nothing that waited in a dump that was put back', async () => {
  await look();
  // As a restore does: the same row, written by another transaction.
  const [row] = await t.db.delete(mailQueueLook).returning();
  await t.db.insert(mailQueueLook).values(row);
  const unsent = { id: waiting, userId: someone, kind: 'news' };
  expect(await look()).toEqual([{ ...unsent, state: 'unsure', failure: 'RESTORED' }]);
  expect(await takeEmail(t.db, { kinds: ['news'] })).toBeUndefined();
  expect((await rowOf()).endedAt).not.toBeNull();
  expect(await look()).toEqual([]);
});

it('sends nothing that waited in a copy of the disk, or while all servers stood still', async () => {
  await look();
  await lastLook('25 hours');
  expect(await look()).toMatchObject([{ id: waiting, state: 'unsure' }]);
});

it('sends what is added after that', async () => {
  await look();
  await lastLook('3 months');
  await look();
  const { organisationId } = await rowOf();
  const row = { organisationId, userId: someone, kind: 'news', key: 'two' };
  await t.db.insert(mailQueue).values(row);
  expect(await look()).toEqual([]);
  expect(await takeEmail(t.db, { kinds: ['news'] })).toMatchObject({ userId: someone });
});
