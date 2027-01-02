import { sql } from 'drizzle-orm';
import { afterAll, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { connectorApps, connectorConnections, endedConnectorKeys } from '../../schema.js';
import { saveOwnConnection } from '../connections.js';
import {
  dropEndedKey,
  holdsEndedTurn,
  prepareEndedRevoke,
  replacementKey,
  restoreEndedTry,
  takeEndedKey,
} from '../ended-keys.js';
import { endConnections } from '../ended.js';
import { finishSignIn } from '../finish-marker.js';
import { startSignIn, takeSignIn } from '../sign-ins.js';

const url = process.env.TEST_POSTGRES_URL;

describe.runIf(url)('several servers that end connections at once', () => {
  let real: RealPostgres;
  let db: TestDb;
  let organisationId: string;
  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'ended_connections');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());

  const ended = Array.from({ length: 6 }, (_, at) => `key ${at}`);
  beforeEach(async () => {
    await db.delete(endedConnectorKeys);
    await db.delete(connectorConnections);
    organisationId = await seedOrganisation(db);
    const sealed = { organisationId, provider: 'files', sealedWith: 'test' };
    const left = { status: 'deactivated', deactivatedAt: new Date() } as const;
    for (const sealedKey of ended) {
      const userId = await seedPerson(db, organisationId, left);
      await db.insert(connectorConnections).values({ ...sealed, userId, sealedKey });
    }
    const here = await seedPerson(db, organisationId, { status: 'active' });
    await db.insert(connectorConnections).values({ ...sealed, userId: here, sealedKey: 'kept' });
  });

  async function reconnect() {
    const userId = await seedPerson(db, organisationId, { status: 'active' });
    const key = { sealedKey: 'new', sealedWith: 'test' };
    const provider = 'google_calendar';
    await db.insert(connectorApps).values({ organisationId, provider, clientId: 'app', ...key });
    await db.insert(endedConnectorKeys).values({
      organisationId,
      userId,
      provider: 'google_drive',
      sealedKey: 'old',
      sealedWith: 'test',
      id: crypto.randomUUID(),
    });
    const actor = { id: userId, organisationId, requestId: null };
    const policy = {
      mayAct: () => true,
      mayManage: () => true,
      mayAssign: () => false,
      canManageRoles: () => false,
      protectedRole: '',
      keptRoles: [],
    };
    return (on = db) =>
      saveOwnConnection(on, actor, policy, { provider, ownClientId: 'app', ...key });
  }

  it('does not claim Drive while a Calendar reconnect is committing', async () => {
    const connect = await reconnect();
    const taken = await whileChanging(
      real,
      (other) => connect(partOf(other)),
      () => takeEndedKey(db),
    );
    expect(taken).toBeUndefined();
    const next = await takeEndedKey(db);
    assert.isDefined(next);
    expect(await replacementKey(db, next, ['google_calendar'])).toMatchObject({
      sealedKey: 'new',
    });
  });

  it('asks Calendar to retry while Drive revocation is in flight', async () => {
    const connect = await reconnect();
    const taken = await takeEndedKey(db);
    assert.isDefined(taken);
    expect(await replacementKey(db, taken, ['google_calendar'])).toBeUndefined();
    expect(await connect()).toBe('revoking');
    await dropEndedKey(db, taken);
    expect(await connect()).toBe('saved');
  });

  it('returning a try after company closure does not revive a previous worker', async () => {
    await reconnect();
    const first = await takeEndedKey(db);
    assert.isDefined(first);
    await db.update(endedConnectorKeys).set({ nextTryAt: new Date(0) });
    const next = await takeEndedKey(db);
    assert.isDefined(next);
    await restoreEndedTry(db, next);
    expect(await holdsEndedTurn(db, first, 5000)).toBe(false);
    await dropEndedKey(db, first);
    await restoreEndedTry(db, first);
    expect(await db.select().from(endedConnectorKeys)).toMatchObject([{ tries: 1 }]);
  });

  it('a stale worker cannot revoke or discard the next turn', async () => {
    const connect = await reconnect();
    const first = await takeEndedKey(db);
    assert.isDefined(first);
    expect(await holdsEndedTurn(db, first, 5000)).toBe(true);
    expect(await holdsEndedTurn(db, first, 300_000)).toBe(false);
    await db.update(endedConnectorKeys).set({ nextTryAt: new Date(0) });
    expect(await holdsEndedTurn(db, first, 5000)).toBe(false);
    const second = await takeEndedKey(db);
    assert.isDefined(second);
    await dropEndedKey(db, first);
    expect(await holdsEndedTurn(db, first, 5000)).toBe(false);
    expect(await holdsEndedTurn(db, second, 5000)).toBe(true);
    expect(await connect()).toBe('revoking');
  });

  it('invalidates a checked Calendar exchange before revoking Drive', async () => {
    await reconnect();
    const [owner] = await db.select().from(endedConnectorKeys);
    assert.isDefined(owner);
    const stateHash = 'a'.repeat(64);
    const finishId = 'b'.repeat(64);
    const pending = {
      provider: 'google_calendar',
      stateHash,
      sealedKey: 'pending',
      sealedWith: 'test',
      coachesMayUse: false,
      readyMadeClientId: null,
    };
    await startSignIn(db, owner, pending);
    expect(await takeSignIn(db, owner, stateHash, finishId)).toBeDefined();
    expect(await takeSignIn(db, owner, finishId, stateHash)).toBeUndefined();

    const turn = await takeEndedKey(db);
    assert.isDefined(turn);
    expect(await prepareEndedRevoke(db, turn, 5000)).toBe(true);
    expect(await finishSignIn(db, owner, finishId, true)).toBe(false);
    await startSignIn(db, owner, pending);
    expect(await takeSignIn(db, owner, stateHash, finishId)).toBeUndefined();

    await dropEndedKey(db, turn);
    expect(await takeSignIn(db, owner, stateHash, finishId)).toBeDefined();
    expect(await prepareEndedRevoke(db, turn, 5000)).toBe(false);
    expect(await finishSignIn(db, owner, finishId, true)).toBe(true);
  });

  /** One round of a server. It ends with a key in its hands after `stopsAfter` of them. */
  const server = async (stopsAfter = Infinity) => {
    const keys: string[] = [];
    await endConnections(db);
    for (let one = await takeEndedKey(db); one !== undefined; one = await takeEndedKey(db)) {
      keys.push(one.sealedKey);
      if (keys.length === stopsAfter) {
        break;
      }
      await dropEndedKey(db, one);
    }
    return keys;
  };

  it('takes another key than one that is being taken, without waiting', async () => {
    await endConnections(db);
    const other = () =>
      db.transaction(async (tx) => {
        await tx.execute(sql`set local lock_timeout = '2s'`);
        return takeEndedKey(tx);
      });
    const [first, second] = await db.transaction(async (tx) => {
      const taken = await takeEndedKey(tx);
      return [taken, await other()];
    });
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(second?.id).not.toBe(first?.id);
  });

  it('gets each key once, and leaves whoever is here connected', async () => {
    const keys = (await Promise.all([server(), server(), server()])).flat();
    expect(keys.toSorted()).toEqual(ended);
    expect(await db.$count(endedConnectorKeys)).toBe(0);
    expect(await db.select().from(connectorConnections)).toMatchObject([{ sealedKey: 'kept' }]);
  });

  it('gets the key of one that stopped, once its turn is over', async () => {
    const stopped = await server(1);
    expect(stopped).toHaveLength(1);
    const others = await Promise.all([server(), server()]);
    expect([...stopped, ...others.flat()].toSorted()).toEqual(ended);
    expect(await server()).toEqual([]);
    await db.update(endedConnectorKeys).set({ nextTryAt: new Date(0) });
    expect((await Promise.all([server(), server()])).flat()).toEqual(stopped);
    expect(await db.$count(endedConnectorKeys)).toBe(0);
  });
});
