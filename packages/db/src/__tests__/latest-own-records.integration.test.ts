import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';
import {
  claimDueConnection,
  latestOwnRecords,
  personPrincipal,
  saveSync,
  type DueConnection,
  type LatestRecordsAsk,
} from '../connectors/index.js';
import { connectorConnections, connectorRecords, users } from '../schema.js';

let t: OpenTestDb;
let org: string;
let ann: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(connectorConnections);
  org = await seedOrganisation(t.db);
  ann = await seedPerson(t.db, org, { email: 'ann@example.test', status: 'active' });
});

const ticket = (title: string, reader: string) => ({
  kind: 'ticket' as const,
  externalId: title,
  title,
  url: null,
  allowedPrincipals: [reader],
});

interface Account {
  organisationId?: string;
  /** Null for a connection of the organisation. */
  userId?: string | null;
  provider?: string;
  reader?: string;
  /** What the same read held before these. */
  before?: ('deal' | 'doc')[];
}

/** Connects an account and saves one read of it, in the order given. */
async function readOnce(titles: string[], account: Account = {}): Promise<void> {
  const { organisationId = org, userId = ann, provider = 'linear', before = [] } = account;
  const reader = account.reader ?? personPrincipal(userId ?? ann);
  await t.db.insert(connectorConnections).values({
    organisationId,
    userId,
    provider,
    sealedKey: 'sealed',
    sealedWith: 'k1',
    coachesMayUse: true,
  });
  const due = (await claimDueConnection(t.db)) as DueConnection;
  expect(
    await saveSync(t.db, due, [
      ...before.map((kind, at) => ({ ...ticket(`${kind} ${at}`, reader), kind })),
      ...titles.map((title) => ticket(title, reader)),
    ]),
  ).toBe(true);
}

const latest = async (ask: Partial<LatestRecordsAsk> = {}) => {
  const all = { organisationId: org, userId: ann, kind: 'ticket' as const, limit: 5, ...ask };
  return (await latestOwnRecords(t.db, all)).map(({ title }) => title);
};
const update = (set: Partial<typeof connectorConnections.$inferInsert>) =>
  t.db
    .update(connectorConnections)
    .set(set)
    .where(and(eq(connectorConnections.organisationId, org), eq(connectorConnections.userId, ann)));

describe('the latest records of a person', () => {
  it('come in the order they were read, and no more than asked for', async () => {
    await readOnce(['zebra', 'apple', 'mango']);
    expect(await latest()).toEqual(['zebra', 'apple', 'mango']);
    expect(await latest({ limit: 2 })).toEqual(['zebra', 'apple']);
  });

  it('take turns between accounts', async () => {
    await readOnce(['linear 1', 'linear 2'], { provider: 'linear' });
    await readOnce(['jira 1', 'jira 2'], { provider: 'jira' });
    expect(await latest({ limit: 3 })).toEqual(['jira 1', 'linear 1', 'jira 2']);
  });

  it('are counted per kind, so a kind that is read last is not behind in another account', async () => {
    await readOnce(['b 1', 'b 2'], { provider: 'b', before: ['deal', 'deal', 'deal'] });
    await readOnce(['a 1', 'a 2'], { provider: 'a' });
    expect(await latest({ limit: 3 })).toEqual(['a 1', 'b 1', 'a 2']);
  });

  it('are of the kind asked for only', async () => {
    await readOnce(['one']);
    expect(await latest({ kind: 'doc' })).toEqual([]);
  });
});

describe('whose records they are', () => {
  it('never someone else’s in the same organisation', async () => {
    const ben = await seedPerson(t.db, org, { email: 'ben@example.test', status: 'active' });
    await readOnce(['ben’s'], { userId: ben });
    expect(await latest()).toEqual([]);
    expect(await latest({ userId: ben })).toEqual(['ben’s']);
  });

  it('never those of someone else’s account, even when a record names this person', async () => {
    const ben = await seedPerson(t.db, org, { email: 'ben@example.test', status: 'active' });
    await readOnce(['ben’s'], { userId: ben, reader: personPrincipal(ann) });
    expect(await latest()).toEqual([]);
  });

  it('never those of another organisation, for a person with the same email there', async () => {
    const other = await seedOrganisation(t.db);
    const there = await seedPerson(t.db, other, { email: 'ann@example.test', status: 'active' });
    await readOnce(['theirs'], { organisationId: other, userId: there });
    expect(await latest()).toEqual([]);
    expect(await latest({ organisationId: other })).toEqual([]);
    expect(await latest({ userId: there })).toEqual([]);
    expect(await latest({ organisationId: other, userId: there })).toEqual(['theirs']);
  });

  it('never what the organisation’s own connection read', async () => {
    await readOnce(['shared'], { userId: null, reader: 'email:ann@example.test' });
    expect(await latest()).toEqual([]);
  });

  it('never those of someone who was deactivated', async () => {
    await readOnce(['one']);
    await t.db
      .update(users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(users.id, ann));
    expect(await latest()).toEqual([]);
  });
});

describe('an account the person does not let coaches use', () => {
  it.each([null, false])('gives nothing when their answer is %s', async (coachesMayUse) => {
    await readOnce(['one']);
    await update({ coachesMayUse });
    expect(await latest()).toEqual([]);
  });
});

describe('an account that does not work now', () => {
  it.each(['key_refused', 'missing_access', 'app_refused', 'unavailable'] as const)(
    'gives nothing while its problem is %s',
    async (problem) => {
      await readOnce(['one']);
      await update({ problem });
      expect(await latest()).toEqual([]);
    },
  );

  it('gives nothing once its last read is a day old', async () => {
    await readOnce(['one']);
    await update({ lastSyncedAt: new Date(Date.now() - 25 * 3_600_000) });
    expect(await latest()).toEqual([]);
  });

  it('gives nothing after it was disconnected', async () => {
    await readOnce(['one']);
    await t.db.delete(connectorConnections);
    expect(await t.db.select().from(connectorRecords)).toEqual([]);
    expect(await latest()).toEqual([]);
  });
});
