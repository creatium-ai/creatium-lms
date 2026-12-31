import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { readJobs, requestRetry, schema, type Database } from '@open-lms/db';
import { openRealPostgres } from '@open-lms/db/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { expect, it, vi } from 'vitest';
import { memoryMediaStore } from '../../../storage/memory-multipart.js';
import { startPackageSweep } from '../sweep.js';

const { organisations, packageLeftovers } = schema;
const url = process.env.TEST_POSTGRES_URL;
const jobs = async (db: Database) =>
  (await readJobs(db)).find(({ name }) => name === 'package-files');

function barrier() {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function seedLeftover(db: Database, store: ReturnType<typeof memoryMediaStore>) {
  const [organisation] = await db
    .insert(organisations)
    .values({ name: 'Package cleanup' })
    .returning();
  const prefix = `scorm/${organisation.id}/${randomUUID()}/${randomUUID()}/`;
  const key = prefix + 'lesson.html';
  await db
    .insert(packageLeftovers)
    .values({ organisationId: organisation.id, storagePrefix: prefix });
  await store.put(key, Readable.from(['x']), { length: 1, contentType: 'text/html' });
  return { prefix, key };
}

it.skipIf(!url)('runs a requested package sweep retry on only one of two workers', async () => {
  const pg = await openRealPostgres(url ?? '', 'package_workers');
  const clients: { release: () => void }[] = [];
  const stop: (ReturnType<typeof startPackageSweep> | undefined)[] = [];
  const ending: Promise<void>[] = [];
  const stopWorker = (index: number) => (ending[index] ??= Promise.resolve(stop[index]?.()));
  const store = memoryMediaStore();
  const allowDelete = barrier();
  try {
    const first = await pg.pool.connect();
    clients.push(first);
    const second = await pg.pool.connect();
    clients.push(second);
    const workers = [first, second].map((client) => drizzle(client, { schema }));
    const { key, prefix } = await seedLeftover(pg.db, store);
    const remove = store.deletePrefix.bind(store);
    const failed = vi
      .spyOn(store, 'deletePrefix')
      .mockRejectedValueOnce(new Error('Storage unavailable'));
    const stopFailed = startPackageSweep(workers[0], store, () => undefined);
    try {
      await expect.poll(() => jobs(pg.db)).toMatchObject({ outcome: 'failed', failures: 1 });
    } finally {
      await stopFailed();
    }
    const original = await jobs(pg.db);
    if (!original) {
      throw new Error('Expected a failed package sweep');
    }
    expect(store.keys()).toEqual([key]);
    expect(await requestRetry(pg.db, 'package-files', original.runId)).toBe('requested');
    expect(await requestRetry(pg.db, 'package-files', original.runId)).toBe('already_requested');
    failed.mockRestore();

    const overlapping = barrier();
    const attempts: { worker: number; prefix: string }[] = [];
    for (const [index, worker] of workers.entries()) {
      stop[index] = startPackageSweep(
        worker,
        {
          ...store,
          async deletePrefix(which, mayGoOn) {
            attempts.push({ worker: index, prefix: which });
            if (attempts.length > 1) {
              overlapping.release();
            }
            await allowDelete.promise;
            await remove(which, mayGoOn);
          },
        },
        () => undefined,
      );
    }
    await expect.poll(() => attempts.length).toBeGreaterThan(0);
    expect(await jobs(pg.db)).toMatchObject({ outcome: 'running', retryRunId: original.runId });
    const loser = attempts[0]?.worker === 0 ? 1 : 0;
    const finished = await Promise.race([
      stopWorker(loser).then(() => 'finished'),
      overlapping.promise.then(() => 'overlap'),
    ]);
    expect(finished).toBe('finished');
    expect(attempts).toEqual([{ worker: 1 - loser, prefix }]);
    allowDelete.release();
    await stopWorker(1 - loser);

    expect(await jobs(pg.db)).toMatchObject({ outcome: 'worked', failures: 0, retryRunId: null });
    expect(await requestRetry(pg.db, 'package-files', original.runId)).toBe('refused');
    expect(await pg.db.select().from(packageLeftovers)).toEqual([]);
    expect(store.keys()).toEqual([]);
  } finally {
    allowDelete.release();
    await Promise.all(stop.map((_worker, index) => stopWorker(index)));
    clients.forEach((client) => client.release());
    await pg.close();
  }
});
