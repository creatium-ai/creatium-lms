import { afterAll, beforeAll, expect, it } from 'vitest';
import { auditAbout, personRow, policy, seedActor, seedSignedIn } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { keepOwnTimeZone } from '../own-time-zone.js';
import { deactivatePerson, reactivatePerson } from '../status.js';

let t: OpenTestDb;
let organisationId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const learner = async () => ({ id: await seedSignedIn(t.db, organisationId), organisationId });
const zoneOf = async ({ id }: { id: string }) => (await personRow(t.db, id))?.timeZone;

it('keeps the newest zone, and changes nothing else about the person', async () => {
  const me = await learner();
  const before = await personRow(t.db, me.id);
  expect(before?.timeZone).toBeNull();
  for (const zone of ['Asia/Kolkata', 'America/New_York', 'UTC']) {
    expect(await keepOwnTimeZone(t.db, me, zone)).toBe(true);
    expect(await personRow(t.db, me.id)).toEqual({ ...before, timeZone: zone });
  }
  expect(await auditAbout(t.db, me.id)).toEqual([]);
});

it('keeps the name of today for one that was renamed', async () => {
  const me = await learner();
  expect(await keepOwnTimeZone(t.db, me, 'Asia/Calcutta')).toBe(true);
  expect(await zoneOf(me)).toBe('Asia/Kolkata');
  expect(await keepOwnTimeZone(t.db, me, 'Asia/Calcutta')).toBe(true);
  expect(await zoneOf(me)).toBe('Asia/Kolkata');
});

it('keeps the one from before when the new one is not known here', async () => {
  const me = await learner();
  await keepOwnTimeZone(t.db, me, 'Asia/Kolkata');
  expect(await keepOwnTimeZone(t.db, me, 'West/Nowhere')).toBe(false);
  expect(await zoneOf(me)).toBe('Asia/Kolkata');
});

it('is cleared when the account is turned off, and is not back when it is on again', async () => {
  const me = await learner();
  await keepOwnTimeZone(t.db, me, 'Asia/Kolkata');
  const admin = await seedActor(t.db, organisationId, 'admin');
  expect(await deactivatePerson(t.db, admin, policy('people'), me.id)).toMatchObject({ ok: true });
  expect(await zoneOf(me)).toBeNull();
  // A page that was still open.
  expect(await keepOwnTimeZone(t.db, me, 'America/New_York')).toBe(false);
  expect(await zoneOf(me)).toBeNull();
  await reactivatePerson(t.db, admin, policy('people'), me.id);
  expect(await zoneOf(me)).toBeNull();
});

it('changes nobody else, in this company or in another', async () => {
  const [me, peer] = [await learner(), await learner()];
  await keepOwnTimeZone(t.db, me, 'Asia/Kolkata');
  expect(await zoneOf(peer)).toBeNull();
  const other = { id: me.id, organisationId: await seedOrganisation(t.db) };
  expect(await keepOwnTimeZone(t.db, other, 'America/New_York')).toBe(false);
  expect(await zoneOf(me)).toBe('Asia/Kolkata');
});
