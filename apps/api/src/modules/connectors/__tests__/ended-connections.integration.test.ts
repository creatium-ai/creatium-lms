import { randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type RecordConnector } from '@open-lms/connectors';
import { googleDriveProvider, hubspotProvider } from '@open-lms/connectors/providers';
import { endConnections, schema } from '@open-lms/db';
import { openTestDb, type OpenTestDb } from '@open-lms/db/testing';
import { secretBox } from '../secret-box.js';
import { type Connectors } from '../settings.js';
import { syncDue } from '../sync.js';
import { connect } from './connected.js';

const REMOVED = 'connector of a deactivated person removed';
const DEACTIVATED = { status: 'deactivated', deactivatedAt: new Date() } as const;
const ACTIVE = { status: 'active', deactivatedAt: null } as const;
const { connectorConnections: connections, endedConnectorKeys: endedKeys, users } = schema;

let t: OpenTestDb;
let box: ReturnType<typeof secretBox>;
let lines: Record<string, unknown>[];
let connectors: Connectors;
const revoke = vi.fn(async (_token: string) => {});
const open = vi.fn(() => {
  const nothing: Pick<RecordConnector, 'records'> = { records: async function* () {} };
  return nothing as RecordConnector;
});

beforeEach(async () => {
  t = await openTestDb();
  box = secretBox(randomBytes(32));
  lines = [];
  revoke.mockReset().mockResolvedValue(undefined);
  open.mockClear();
  const providers = [
    { ...hubspotProvider(), revoke, open },
    { ...googleDriveProvider(), revoke, open },
  ];
  connectors = { box, personal: { returnUrl: 'https://lms.example.test/return', providers } };
});
afterEach(() => t.close());

const sync = () => syncDue(t.db, connectors, (line) => void lines.push({ ...line }));
const about = (msg: string) => lines.filter((line) => String(line.msg).startsWith(msg));
/** Some companies, each with one person who connected an account and has left since. */
async function people(count: number): Promise<string[]> {
  const companies: string[] = [];
  for (let at = 0; at < count; at++) {
    companies.push(await connect(t, box, at));
  }
  await t.db.update(users).set(DEACTIVATED);
  return companies;
}
/** As when the server ended, and its turn with a key is over. */
const turnIsOver = () => t.db.update(endedKeys).set({ nextTryAt: new Date(0) });
const left = async () => ({
  connections: await t.db.$count(connections),
  keys: await t.db.$count(endedKeys),
});

/** Asks about the app fail, as when the database is gone for a moment. */
function failAsking(times: number): void {
  const select = t.db.select.bind(t.db) as (fields: object) => unknown;
  let failed = 0;
  vi.spyOn(t.db, 'select').mockImplementation(((fields: object) => {
    if (failed < times && 'clientId' in fields) {
      failed++;
      throw new Error('the connection to the database was lost');
    }
    return select(fields);
  }) as typeof t.db.select);
}

describe('while the first provider has not answered yet', () => {
  /** The first look stands still at the first key. `finish` lets the provider answer. */
  async function paused() {
    let finish = (): void => undefined;
    revoke.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const look = sync();
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledOnce());
    return async () => {
      finish();
      await look;
    };
  }

  it('someone who is set active again is still disconnected', async () => {
    await people(2);
    const goOn = await paused();
    await t.db.update(users).set(ACTIVE);
    await goOn();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(open).not.toHaveBeenCalled();
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });

  it('someone who comes back can connect again, and only the old sign-in ends', async () => {
    const companies = await people(2);
    const goOn = await paused();
    await t.db.update(users).set(ACTIVE);
    for (const organisationId of companies) {
      const [{ id: userId }] = await t.db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.organisationId, organisationId));
      const owner = { organisationId, provider: 'hubspot', userId };
      await t.db.insert(connections).values({ ...owner, ...box.seal('new', owner) });
    }
    await goOn();
    expect(revoke.mock.calls.map(([token]) => token)).toEqual(['sample', 'sample']);
    expect(open).toHaveBeenCalledTimes(2);
    expect(await left()).toEqual({ connections: 2, keys: 0 });
  });

  it('another server goes on with the others, and with the first once its turn is over', async () => {
    await people(3);
    await paused();
    await sync();
    expect(revoke).toHaveBeenCalledTimes(3);
    expect(await left()).toEqual({ connections: 0, keys: 1 });
    await turnIsOver();
    await sync();
    expect(revoke).toHaveBeenCalledTimes(4);
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });
});

describe('a connection made while a key was waiting', () => {
  it.each([
    ['google_drive', 'google_drive', 'new'],
    ['google_drive', 'google_calendar', 'new'],
    ['hubspot', 'hubspot', 'sample'],
  ])('protects %s when the person reconnects to %s', async (provider, next, token) => {
    const [organisationId] = await people(1);
    const [{ id: userId }] = await t.db.select({ id: users.id }).from(users);
    const owner = { organisationId, userId, provider };
    await t.db.update(connections).set({ provider, ...box.seal('sample', owner) });
    await endConnections(t.db);
    await t.db.update(users).set(ACTIVE);
    const current = { ...owner, provider: next };
    await t.db
      .insert(connections)
      .values({ ...current, ...box.seal(token, current), nextSyncAt: null });

    await sync();
    expect(revoke).not.toHaveBeenCalled();
    expect(await left()).toEqual({ connections: 1, keys: 0 });
  });
});

describe('one that cannot be revoked', () => {
  const done = { level: 'info', msg: REMOVED, provider: 'hubspot' };

  it('does not hold up the others, and is tried again when the fault was here', async () => {
    await people(3);
    failAsking(1);
    await sync();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(lines).toEqual([
      {
        level: 'error',
        msg: `${REMOVED}, but not revoked`,
        provider: 'hubspot',
        reason: 'the connection to the database was lost',
      },
      { ...done, revoked: true },
      { ...done, revoked: true },
    ]);
    await turnIsOver();
    await sync();
    expect(revoke).toHaveBeenCalledTimes(3);
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });

  it('is given up after three tries, and the log says so', async () => {
    await people(1);
    failAsking(Infinity);
    for (let look = 0; look < 5; look++) {
      await sync();
      await turnIsOver();
    }
    expect(about(`${REMOVED}, but not revoked`)).toHaveLength(3);
    expect(about('connector of a deactivated person given up')).toEqual([
      {
        level: 'error',
        msg: 'connector of a deactivated person given up: never revoked',
        provider: 'hubspot',
      },
    ]);
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });

  it('is tried once when the provider refuses', async () => {
    await people(2);
    revoke.mockRejectedValueOnce(new Error('no'));
    await sync();
    expect(lines).toEqual([
      { ...done, revoked: false },
      { ...done, revoked: true },
    ]);
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });

  it('gives up after three tries when its key never opens', async () => {
    await people(2);
    const [{ id }] = await t.db.select({ id: connections.id }).from(connections).limit(1);
    await t.db.update(connections).set({ sealedWith: 'lost' }).where(eq(connections.id, id));
    await sync();
    expect(revoke).toHaveBeenCalledOnce();
    expect(about(REMOVED).map(({ revoked }) => revoked)).toEqual(
      expect.arrayContaining([true, false]),
    );
    expect(await left()).toEqual({ connections: 0, keys: 1 });
    for (let attempt = 2; attempt <= 3; attempt++) {
      await turnIsOver();
      await sync();
      expect(await t.db.select().from(endedKeys)).toMatchObject([{ tries: attempt }]);
    }
    await turnIsOver();
    await sync();
    expect(revoke).toHaveBeenCalledOnce();
    expect(about('connector of a deactivated person given up')).toHaveLength(1);
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });

  it('leaves the token for a server with the new key during rotation', async () => {
    await people(1);
    connectors.box = secretBox(randomBytes(32));
    await sync();
    expect(revoke).not.toHaveBeenCalled();
    expect(await left()).toEqual({ connections: 0, keys: 1 });
    connectors.box = box;
    await turnIsOver();
    await sync();
    expect(revoke).toHaveBeenCalledOnce();
    expect(revoke.mock.calls[0][0]).toBe('sample');
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });

  it('keeps the last try when the company closes during the claim', async () => {
    await people(1);
    await endConnections(t.db);
    await t.db.update(endedKeys).set({ tries: 2 });
    await t.db.execute(sql`create function close_on_claim() returns trigger language plpgsql as
      $$ begin update organisations set closed_at = now(); return new; end $$`);
    await t.db.execute(sql`create trigger close_on_claim after update on ended_connector_keys
      for each row when (new.tries = 3) execute function close_on_claim()`);
    await sync();
    expect(revoke).not.toHaveBeenCalled();
    expect(await t.db.select().from(endedKeys)).toMatchObject([{ tries: 2 }]);

    await t.db.execute(sql`drop trigger close_on_claim on ended_connector_keys`);
    await t.db.update(schema.organisations).set({ closedAt: null });
    await turnIsOver();
    await sync();
    expect(revoke).toHaveBeenCalledOnce();
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });

  it('waits while its company is closed, and goes on once it is open again', async () => {
    await people(2);
    const { organisations } = schema;
    // Both close during the first request, whichever of them that is for.
    revoke.mockImplementationOnce(async () => {
      await t.db.update(organisations).set({ closedAt: new Date() });
    });
    await sync();
    expect(revoke).toHaveBeenCalledOnce();
    await turnIsOver();
    await sync();
    expect(revoke).toHaveBeenCalledOnce();
    expect(await left()).toEqual({ connections: 0, keys: 1 });
    await t.db.update(organisations).set({ closedAt: null });
    await sync();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(await left()).toEqual({ connections: 0, keys: 0 });
  });
});
