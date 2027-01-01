import { expect, it } from 'vitest';
import { createDb } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;

it.skipIf(!url)('no statement waits until Postgres has compiled it', async () => {
  const { $client: pool } = createDb(url);
  const { rows } = await pool.query<{ jit: string }>('show jit');
  expect(rows).toEqual([{ jit: 'off' }]);
  await pool.end();
});
