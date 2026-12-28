import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withStatus } from '../../__tests__/enrolment-rules.js';
import { auditAbout } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { connectorConnections, endedConnectorKeys } from '../../schema.js';
import { DAYS_WITHOUT_APP, endConnections, removeLeftBehind } from '../ended.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});

const personWith = async (status: 'active' | 'deactivated', ...providers: string[]) => {
  const userId = await seedPerson(t.db, org, withStatus(status));
  const key = { sealedKey: 'sealed', sealedWith: 'k1' };
  await t.db
    .insert(connectorConnections)
    .values(providers.map((provider) => ({ organisationId: org, provider, userId, ...key })));
  return userId;
};
const providersOf = async (userId: string) =>
  (await auditAbout(t.db, userId)).map(({ details }) => (details as { provider: string }).provider);

it('records whose account was disconnected and at which provider, by nobody', async () => {
  const left = await personWith('deactivated', 'google_drive');

  await endConnections(t.db);

  expect(await auditAbout(t.db, left)).toEqual([
    {
      action: 'person.account_disconnected',
      actorType: 'person',
      actorId: null,
      organisationId: org,
      details: { provider: 'google_drive' },
      requestId: null,
    },
  ]);
});

it('records each account once, and nothing of somebody who is still here', async () => {
  const left = await personWith('deactivated', 'google_drive', 'linear');
  const here = await personWith('active', 'google_drive');

  await endConnections(t.db);
  await endConnections(t.db);

  expect((await providersOf(left)).sort()).toEqual(['google_drive', 'linear']);
  expect(await providersOf(here)).toEqual([]);
});

describe('a stop before the record is written', () => {
  const removeTrigger = sql`drop trigger if exists refuse on audit_events`;
  beforeEach(async () => {
    await t.db.execute(sql`create or replace function refuse() returns trigger language plpgsql as
      $$ begin raise exception 'no record'; end $$`);
    await t.db.execute(sql`create trigger refuse before insert on audit_events
      for each row execute function refuse()`);
  });
  afterEach(() => t.db.execute(removeTrigger));

  it('leaves the account connected, and the next run ends it with one record', async () => {
    const left = await personWith('deactivated', 'google_drive');
    const stored = async () => ({
      connections: await t.db.$count(connectorConnections, eq(connectorConnections.userId, left)),
      keys: await t.db.$count(endedConnectorKeys, eq(endedConnectorKeys.userId, left)),
      records: (await providersOf(left)).length,
    });

    await expect(endConnections(t.db)).rejects.toThrow();
    expect(await stored()).toEqual({ connections: 1, keys: 0, records: 0 });

    await t.db.execute(removeTrigger);
    await endConnections(t.db);
    await endConnections(t.db);
    expect(await stored()).toEqual({ connections: 0, keys: 1, records: 1 });
  });
});

describe('the server no longer has its ready-made app', () => {
  const throughReadyMade = async (days: number, ...providers: string[]) => {
    const userId = await personWith('active', ...providers);
    await t.db
      .update(connectorConnections)
      .set({
        readyMadeClientId: 'server-app',
        appMissingSince: sql`now() - make_interval(days => ${days})`,
      })
      .where(eq(connectorConnections.userId, userId));
    return userId;
  };

  it('records each account that ended with it, in its own company', async () => {
    const first = await throughReadyMade(DAYS_WITHOUT_APP + 1, 'google_drive', 'linear');
    const mine = org;
    org = await seedOrganisation(t.db);
    const other = await throughReadyMade(DAYS_WITHOUT_APP + 1, 'google_drive');

    expect(await removeLeftBehind(t.db, ['linear'])).toBe(2);
    expect(await removeLeftBehind(t.db, ['linear'])).toBe(0);

    const ended = (organisationId: string) => ({
      action: 'person.account_disconnected',
      actorId: null,
      organisationId,
      details: { provider: 'google_drive' },
    });
    expect(await auditAbout(t.db, first)).toMatchObject([ended(mine)]);
    expect(await auditAbout(t.db, other)).toMatchObject([ended(org)]);
  });

  it('records nothing while the app may still come back', async () => {
    const waiting = await throughReadyMade(DAYS_WITHOUT_APP - 1, 'google_drive');
    expect(await removeLeftBehind(t.db, [])).toBe(0);
    expect(await auditAbout(t.db, waiting)).toEqual([]);
  });
});
