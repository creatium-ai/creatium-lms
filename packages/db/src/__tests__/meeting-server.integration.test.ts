import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  findMeetingServer,
  meetingServerSummary,
  removeMeetingServer,
  resealMeetingServer,
  saveMeetingServer,
} from '../meeting-server.js';
import { type PeopleActor } from '../people/types.js';
import { auditEvents } from '../schema.js';
import { policy, seedActor } from './people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

const access = policy('roles');
const ADDRESS = 'https://meet.example.test/bigbluebutton';
const OTHER = 'https://rooms.example.test/bigbluebutton';
let t: OpenTestDb;
let org: string;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});

interface Sent {
  address?: string;
  sealed?: string;
  seen?: Date | null;
  by?: PeopleActor;
}
const save = ({ address = ADDRESS, sealed, seen, by = admin }: Sent = {}) =>
  saveMeetingServer(t.db, by, access, {
    provider: 'bigbluebutton',
    address,
    ...(sealed && { key: { sealedKey: sealed, sealedWith: 'k1' } }),
    seenChangedAt: seen,
  });
const remove = (seen?: Date | null) => removeMeetingServer(t.db, admin, access, seen);
const stored = () => findMeetingServer(t.db, org);
const changedAt = async () => new Date((await stored())?.changedAt.toISOString() ?? '');
const records = async () =>
  (await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org))).map(
    ({ action, details }) => [action, details],
  );

it('keeps one server for a company, and writes down what kind of thing changed', async () => {
  expect(await save({ sealed: 'one' })).toBe('saved');
  expect(await save({ sealed: 'two' })).toBe('saved');
  expect(await stored()).toMatchObject({ address: ADDRESS, sealedKey: 'two' });
  expect(await remove()).toBe('done');
  expect(await remove()).toBe('not_found');
  expect(await records()).toEqual(
    expect.arrayContaining([
      ['meeting_server.saved', { changed: ['address', 'secret'] }],
      ['meeting_server.saved', { changed: ['secret'] }],
      ['meeting_server.removed', {}],
    ]),
  );
  expect(JSON.stringify(await records())).not.toMatch(/example\.test|one|two/);
});

it('asks for the secret again for another address, and for the first save', async () => {
  expect(await save()).toBe('key_needed');
  await save({ sealed: 'one' });
  expect(await save({ address: OTHER })).toBe('key_needed');
  expect(await save()).toBe('saved');
  expect(await stored()).toMatchObject({ address: ADDRESS, sealedKey: 'one' });
});

it('does not replace or remove what someone else saved since it was seen', async () => {
  await save({ sealed: 'one' });
  const seen = await changedAt();
  // Two changes need two times to tell apart.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await save({ sealed: 'two' });
  for (const old of [seen, null]) {
    expect(await save({ sealed: 'three', seen: old })).toBe('moved');
    expect(await remove(old)).toBe('moved');
  }
  expect(await save({ sealed: 'three', seen: await changedAt() })).toBe('saved');
});

it('lets nobody without the role change it, and shows no other company’s', async () => {
  const author = await seedActor(t.db, org, 'author');
  expect(await save({ sealed: 'one', by: author })).toBe('not_allowed');
  await save({ sealed: 'one' });
  const other = await seedOrganisation(t.db);
  expect(await meetingServerSummary(t.db, other)).toBeUndefined();
  expect(await meetingServerSummary(t.db, org)).not.toHaveProperty('sealedKey');
});

it('is not sealed again over a secret that was replaced meanwhile', async () => {
  await save({ sealed: 'one' });
  const before = (await stored())!;
  await save({ sealed: 'two' });
  await resealMeetingServer(t.db, before, { sealedKey: 'old again', sealedWith: 'k2' });
  expect(await stored()).toMatchObject({ sealedKey: 'two', sealedWith: 'k1' });
});
