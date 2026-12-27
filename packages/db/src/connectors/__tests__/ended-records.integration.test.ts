import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { withStatus } from '../../__tests__/enrolment-rules.js';
import { auditAbout } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { connectorConnections } from '../../schema.js';
import { removeEndedConnections } from '../ended.js';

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

  await removeEndedConnections(t.db);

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

  await removeEndedConnections(t.db);
  await removeEndedConnections(t.db);

  expect((await providersOf(left)).sort()).toEqual(['google_drive', 'linear']);
  expect(await providersOf(here)).toEqual([]);
});
