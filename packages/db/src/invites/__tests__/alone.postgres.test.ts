import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { aloneWithAddress } from '../alone.js';

const URL = process.env.TEST_POSTGRES_URL;
const EMAIL = 'ada@example.test';

// Two connections, as two servers have: the database of the other tests has only one.
describe.skipIf(!URL)('one piece of work for an address at a time', () => {
  let real: RealPostgres;
  beforeAll(async () => {
    real = await openRealPostgres(URL ?? '', 'invite_alone');
  });
  afterAll(() => real.close());

  it('turns a second one away meanwhile, and takes one for another address', async () => {
    const other = () => aloneWithAddress(real.db, 'ADA@example.test', () => Promise.resolve('two'));
    const first = await aloneWithAddress(real.db, EMAIL, async () => ({
      same: await other(),
      another: await aloneWithAddress(real.db, 'grace@example.test', () => Promise.resolve('hers')),
    }));

    expect(first).toEqual({ result: { same: undefined, another: { result: 'hers' } } });
    expect(await other()).toEqual({ result: 'two' });
  });

  it('is free again after work that failed', async () => {
    const failed = aloneWithAddress(real.db, EMAIL, () => Promise.reject(new Error('no answer')));
    await expect(failed).rejects.toThrow('no answer');
    expect(await aloneWithAddress(real.db, EMAIL, () => Promise.resolve(1))).toEqual({ result: 1 });
  });
});
