import { expect, it } from 'vitest';
import { createDb } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;

/** Every open connection that keeps this process from ending. */
const holding = () =>
  process.getActiveResourcesInfo().filter((name) => name === 'TCPSocketWrap').length;

// Else a server that is told to stop waits ten seconds for connections nobody uses.
it.skipIf(!url)('lets the process end once no query is running', async () => {
  const before = holding();
  const db = createDb(url);

  const asked = db.$client.query('select pg_sleep(0.3)');
  await expect.poll(holding).toBe(before + 1);
  await asked;

  expect(holding()).toBe(before);
  await db.$client.end();
});
