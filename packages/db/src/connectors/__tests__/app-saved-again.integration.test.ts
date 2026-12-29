import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { connectorApps, connectorConnections } from '../../schema.js';
import { saveApp, type SavedApp, type SeenApp } from '../apps.js';

const PROVIDER = 'google_drive';
const RULES = policy('people');
const LONG_AGO = new Date('2026-01-02T03:04:05Z');
const READY_MADE: SavedApp = { provider: PROVIDER, clientId: null };
const OWN: SavedApp = { provider: PROVIDER, clientId: 'own', sealedKey: 'one', sealedWith: 'k1' };

let t: OpenTestDb;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});

const save = (app: SavedApp, seen?: SeenApp) => saveApp(t.db, admin, RULES, app, seen);
const saved = async () => {
  const mine = eq(connectorApps.organisationId, admin.organisationId);
  const [row] = await t.db.select().from(connectorApps).where(mine);
  return row;
};
const age = async () => {
  const mine = eq(connectorApps.organisationId, admin.organisationId);
  await t.db.update(connectorApps).set({ savedAt: LONG_AGO }).where(mine);
};
const records = async () => (await auditAbout(t.db, (await saved()).id)).length;

it('answers the ready-made app chosen again, with no record and no new time', async () => {
  await save(READY_MADE, null);
  await age();

  expect(await save(READY_MADE)).toBe('saved');
  expect(await save(READY_MADE, LONG_AGO)).toBe('saved');

  expect((await saved()).savedAt).toEqual(LONG_AGO);
  expect(await records()).toBe(1);
});

it('still refuses it to somebody who saw no app there', async () => {
  await save(READY_MADE, null);
  expect(await save(READY_MADE, null)).toBe('changed');
});

it('records each change between the ready-made app and an own one', async () => {
  await save(READY_MADE);
  await save(READY_MADE);
  await save(OWN);
  expect(await saved()).toMatchObject({ clientId: 'own', sealedKey: 'one' });
  await save(READY_MADE);
  expect(await saved()).toMatchObject({ clientId: null, sealedKey: null });
  expect(await records()).toBe(3);
});

it('records an own app each time, as its secret may be a new one', async () => {
  await save(OWN);
  await save({ ...OWN, sealedKey: 'two' });
  expect(await saved()).toMatchObject({ sealedKey: 'two' });
  expect(await records()).toBe(2);
});

describe('whoever connected through the app before', () => {
  const connect = async (organisationId: string, provider = PROVIDER) => {
    const userId = await seedPerson(t.db, organisationId, { status: 'active' });
    const key = { sealedKey: 'sealed', sealedWith: 'k1' };
    const [{ id }] = await t.db
      .insert(connectorConnections)
      .values({ organisationId, provider, userId, ...key })
      .returning({ id: connectorConnections.id });
    return async () => {
      const [row] = await t.db
        .select({ problem: connectorConnections.problem, next: connectorConnections.nextSyncAt })
        .from(connectorConnections)
        .where(eq(connectorConnections.id, id));
      return { problem: row.problem, waits: row.next === null };
    };
  };
  const ENDED = { problem: 'key_refused', waits: true };
  const GOES_ON = { problem: null, waits: false };

  it('stays connected when only the secret is new', async () => {
    await save(OWN);
    const person = await connect(admin.organisationId);
    await save({ ...OWN, sealedKey: 'two' });
    expect(await person()).toEqual(GOES_ON);
  });

  it.each([[undefined], [LONG_AGO]])(
    'has to connect again when the company changes to another own app, seen %s',
    async (seen) => {
      await save(OWN);
      await age();
      const one = await connect(admin.organisationId);
      const two = await connect(admin.organisationId);
      const elsewhere = await connect(admin.organisationId, 'linear');
      const others = await connect(await seedOrganisation(t.db));
      expect(await save({ ...OWN, clientId: 'another' }, seen)).toBe('saved');
      expect([await one(), await two()]).toEqual([ENDED, ENDED]);
      expect([await elsewhere(), await others()]).toEqual([GOES_ON, GOES_ON]);
    },
  );
});
