import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { registerDevice, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { pushAlerts } from '../push.js';
import { google } from './google.js';

const at = new Date('2026-05-01T14:00:00Z');
const people = 125;
const perRound = 40;
let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
  const organisationId = await seedOrganisation(t.db);
  const words = { title: 'New lesson', message: 'Only in the inbox', sentAt: at };
  const [notice] = await t.db
    .insert(schema.notifications)
    .values({ organisationId, ...words, audience: 'everyone', audienceName: 'All' })
    .returning();
  for (let i = 0; i < people; i++) {
    const id = await seedPerson(t.db, organisationId, { status: 'active' });
    const phone = { token: `phone-${i}`, key: 'A'.repeat(43), timeZone: 'America/Chicago' };
    await registerDevice(t.db, { organisationId, id }, { ...phone, platform: 'android' });
    const receipt = { organisationId, userId: id, notificationId: notice.id, sentAt: at };
    await t.db.insert(schema.notificationReceipts).values(receipt);
  }
});
afterAll(() => t.close());

it('stops after a round that Google refused, so the others are not lost with it', async () => {
  const down = google(() => new Response('busy', { status: 503 }));
  const log = vi.fn();
  expect(await pushAlerts(t.db, log, down.authorize, at)).toEqual({
    succeeded: 0,
    failed: perRound,
  });
  expect(log).toHaveBeenCalledOnce();
});

it('starts no new round once the server is told to stop', async () => {
  const fake = google();
  const stopping = () => fake.messages.length > 0;
  const counts = await pushAlerts(t.db, vi.fn(), fake.authorize, at, [], stopping);
  expect(counts).toEqual({ succeeded: perRound, failed: 0 });
});

it('goes on until everybody has it, each once', async () => {
  const fake = google();
  const rest = people - 2 * perRound;
  expect(rest).toBeGreaterThan(perRound);
  expect(await pushAlerts(t.db, vi.fn(), fake.authorize, at)).toEqual({
    succeeded: rest,
    failed: 0,
  });
  expect(new Set(fake.messages.map(({ token }) => token)).size).toBe(rest);
  expect(fake.messages).toHaveLength(rest);
  expect(fake.assertions).toHaveLength(1);
});
