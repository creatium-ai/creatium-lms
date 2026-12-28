import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { connectorConnections, endedConnectorKeys } from '../../schema.js';
import { dropEndedKey, takeEndedKey } from '../ended-keys.js';
import { endConnections } from '../ended.js';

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
