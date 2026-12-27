import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { connectorConnections } from '../../schema.js';
import { removeEndedConnection } from '../ended.js';

const url = process.env.TEST_POSTGRES_URL;

describe.runIf(url)('several servers that remove ended connections at once', () => {
  let real: RealPostgres;
  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'ended_connections');
  });
  afterAll(() => real.close());

  it('get each of them once', async () => {
    const db = real.db as unknown as TestDb;
    const organisationId = await seedOrganisation(db);
    const sealed = { organisationId, provider: 'files', sealedWith: 'test' };
    const left = { status: 'deactivated', deactivatedAt: new Date() } as const;
    const ended = Array.from({ length: 6 }, (_, at) => `key ${at}`);
    for (const sealedKey of ended) {
      const userId = await seedPerson(db, organisationId, left);
      await db.insert(connectorConnections).values({ ...sealed, userId, sealedKey });
    }
    const here = await seedPerson(db, organisationId, { status: 'active' });
    await db.insert(connectorConnections).values({ ...sealed, userId: here, sealedKey: 'kept' });

    const server = async () => {
      const keys: string[] = [];
      for (
        let one = await removeEndedConnection(db);
        one !== undefined;
        one = await removeEndedConnection(db)
      ) {
        keys.push(one.sealedKey);
      }
      return keys;
    };
    const keys = (await Promise.all([server(), server(), server()])).flat();

    expect(keys.toSorted()).toEqual(ended);
    expect(await db.$count(connectorConnections)).toBe(1);
  });
});
