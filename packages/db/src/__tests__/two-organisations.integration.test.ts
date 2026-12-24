import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { findXapiStatements } from '../courses/cmi5/index.js';
import {
  claimDueConnection,
  listConnections,
  removeConnection,
  requestSync,
  saveConnection,
  saveSync,
  type DueConnection,
} from '../connectors/index.js';
import { readOverview } from '../overview/read.js';
import { createScimPerson } from '../people/scim.js';
import { connectorConnections, connectorRecords, users, xapiStatements } from '../schema.js';
import { wholeOrganisation } from '../unit-scope.js';
import { launchCmi5, seedCmi5Package } from './cmi5-seeds.js';
import { seedEnrolment } from './course-seeds.js';
import { anyone } from './every-table-seeds.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

// Where two organisations can hold the same thing, only the organisation in the query tells whose
// it is: the same tool connected, the same id in a directory, the same id for a statement.

let t: OpenTestDb;
let mine: string;
let theirs: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(connectorConnections);
  theirs = await seedOrganisation(t.db);
  mine = await seedOrganisation(t.db);
});

const adminOf = async (organisationId: string) => ({
  organisationId,
  id: await seedPerson(t.db, organisationId, { status: 'active' }),
  requestId: null,
});

describe('the same tool connected by both', () => {
  const key = { provider: 'hubspot', sealedKey: 'sealed', sealedWith: 'k1' };
  const connectBoth = async () => {
    const admin = await adminOf(mine);
    expect(await saveConnection(t.db, await adminOf(theirs), anyone, key)).toBe('saved');
    expect(await saveConnection(t.db, admin, anyone, key)).toBe('saved');
    return admin;
  };

  it('is listed and removed for one of them only', async () => {
    const admin = await connectBoth();
    expect(await listConnections(t.db, { organisationId: mine })).toHaveLength(1);
    await removeConnection(t.db, admin, anyone, { provider: 'hubspot', own: false });
    expect(await listConnections(t.db, { organisationId: mine })).toEqual([]);
    expect(await listConnections(t.db, { organisationId: theirs })).toHaveLength(1);
  });

  it('is synced for one of them only', async () => {
    await connectBoth();
    const later = new Date(Date.now() + 3_600_000);
    await t.db.update(connectorConnections).set({ nextSyncAt: later });
    await requestSync(t.db, { organisationId: mine }, 'hubspot');
    expect(await claimDueConnection(t.db)).toMatchObject({ organisationId: mine });
    expect(await claimDueConnection(t.db)).toBeUndefined();
  });

  it('keeps no record that only names people of the other', async () => {
    await seedPerson(t.db, theirs, { email: 'only-theirs@example.test', status: 'active' });
    await saveConnection(t.db, await adminOf(mine), anyone, key);
    const due = (await claimDueConnection(t.db)) as DueConnection;
    const record = {
      kind: 'deal' as const,
      externalId: '1',
      title: 'Deal',
      url: null,
      allowedPrincipals: ['email:only-theirs@example.test'],
    };
    expect(await saveSync(t.db, due, [record])).toBe(true);
    expect(await t.db.select().from(connectorRecords)).toEqual([]);
  });
});

it('someone both directories removed comes back in one of them only', async () => {
  const gone = {
    email: 'gone@example.test',
    status: 'deactivated' as const,
    deactivatedAt: new Date(),
    source: 'scim' as const,
    sourceId: 'gone-1',
    scimUserName: 'gone@example.test',
    scimDeletedAt: new Date(),
  };
  const id = await seedPerson(t.db, mine, gone);
  await seedPerson(t.db, theirs, gone);
  const directory = { organisationId: mine, id: null, requestId: null };
  const back = await createScimPerson(t.db, directory, anyone, {
    userName: gone.email,
    email: gone.email,
    displayName: null,
    name: null,
    externalId: gone.sourceId,
    active: true,
  });
  expect(back.id).toBe(id);
  const stillGone = await t.db
    .select({ organisationId: users.organisationId })
    .from(users)
    .where(and(inArray(users.organisationId, [mine, theirs]), isNotNull(users.scimDeletedAt)));
  expect(stillGone).toEqual([{ organisationId: theirs }]);
});

it('a statement is found by its id for the organisation that has it', async () => {
  for (const org of [theirs, mine]) {
    const enrolled = await seedEnrolment(t.db, org);
    await seedCmi5Package(t.db, org, enrolled.courseId);
    await launchCmi5(t.db, enrolled);
  }
  const [{ id }] = await t.db
    .select()
    .from(xapiStatements)
    .where(eq(xapiStatements.organisationId, theirs));
  expect(await findXapiStatements(t.db, theirs, [id])).toHaveLength(1);
  expect(await findXapiStatements(t.db, mine, [id])).toEqual([]);
});

it('people who never signed in are counted for one of them only', async () => {
  const createdAt = new Date(Date.now() - 100 * 24 * 3_600_000);
  await seedPerson(t.db, theirs, { status: 'invited', createdAt });
  await seedPerson(t.db, theirs, { status: 'invited', createdAt });
  await seedPerson(t.db, mine, { status: 'invited', createdAt });
  const overview = await readOverview(t.db, {
    organisationId: mine,
    days: 30,
    people: wholeOrganisation(mine),
  });
  expect(JSON.stringify(overview)).toContain('"invitedNotSignedIn":1');
});
