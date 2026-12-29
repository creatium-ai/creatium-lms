import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { connectorApps, connectorConnections } from '../../schema.js';
import { removeApp } from '../apps.js';

const PROVIDER = 'google_drive';
const RULES = policy('people');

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

const appIn = async (organisationId: string) => {
  const [app] = await t.db
    .insert(connectorApps)
    .values({ organisationId, provider: PROVIDER })
    .returning({ id: connectorApps.id });
  return app.id;
};
const connect = async (organisationId: string, provider = PROVIDER) => {
  const userId = await seedPerson(t.db, organisationId, { status: 'active' });
  const key = { sealedKey: 'sealed', sealedWith: 'k1' };
  await t.db.insert(connectorConnections).values({ organisationId, provider, userId, ...key });
};
const removal = (people: string) => [
  {
    action: 'connector_app.removed',
    actorId: admin.id,
    details: { provider: PROVIDER, disconnected: people },
  },
];

it('records how many people were disconnected with it, and no one else', async () => {
  const app = await appIn(org);
  await connect(org);
  await connect(org);
  await connect(org, 'linear');
  await connect(await seedOrganisation(t.db));

  expect(await removeApp(t.db, admin, RULES, PROVIDER)).toBe('removed');

  expect(await auditAbout(t.db, app)).toMatchObject(removal('2'));
});

it('records that it was nobody', async () => {
  const app = await appIn(org);
  await removeApp(t.db, admin, RULES, PROVIDER);
  expect(await auditAbout(t.db, app)).toMatchObject(removal('0'));
});
