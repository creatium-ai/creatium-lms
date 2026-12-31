import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { readJobs, requestRetry, schema, type Database } from '@open-lms/db';
import { fileItem, openRealPostgres, PART, READY } from '@open-lms/db/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolClient } from 'pg';
import { expect, it, vi } from 'vitest';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { startVideoSweep } from '../sweep.js';

const url = process.env.TEST_POSTGRES_URL;
const JOB = 'video-files';
const RETRY_MS = 60_000;
const SWEEP_MS = 15 * RETRY_MS;
const current = async (db: Database) => (await readJobs(db)).find(({ name }) => name === JOB);

async function videosInStorage(db: Database, store: ReturnType<typeof memoryMediaStore>) {
  const [{ id: organisationId }] = await db
    .insert(schema.organisations)
    .values({ name: 'Video sweep retry' })
    .returning();
  const [kept, discarded, unavailable] = await db
    .insert(schema.videos)
    .values(
      ['kept', 'discarded', 'unavailable'].map((name) => ({
        ...READY,
        organisationId,
        storageKey: `videos/${organisationId}/${randomUUID()}`,
        fileName: `${name}.mp4`,
        byteSize: 1,
        partSize: PART,
        expiresAt: new Date(),
      })),
    )
    .returning();
  await db.insert(schema.courses).values({ ...fileItem(kept.id), organisationId });
  for (const { storageKey } of [kept, discarded, unavailable]) {
    await store.put(storageKey, Readable.from(['v']), { length: 1, contentType: 'video/mp4' });
  }
  return { kept, discarded, unavailable };
}

function watchDeletion(store: ReturnType<typeof memoryMediaStore>, unavailableKey: string) {
  const attempts: string[] = [];
  const rounds = Array.from({ length: 3 }, () => Promise.withResolvers<void>());
  const remove = store.deletePrefix.bind(store);
  let unavailableAttempts = 0;
  store.deletePrefix = async (key, mayGoOn) => {
    attempts.push(key);
    if (key === unavailableKey) {
      const attempt = unavailableAttempts++;
      await rounds[Math.min(attempt, 2)]?.promise;
      if (attempt < 2) {
        throw new Error('Storage unavailable');
      }
    }
    await remove(key, mayGoOn);
  };
  return { attempts, rounds, unavailableAttempts: () => unavailableAttempts };
}

async function jobWithOutcome(db: Database, outcome: 'partly' | 'failed' | 'worked') {
  await expect.poll(() => current(db)).toMatchObject({ outcome });
  const job = await current(db);
  if (!job) {
    throw new Error('Expected a recorded video sweep');
  }
  return job;
}

it.skipIf(!url)(
  'recovers a failed video sweep once across two workers after partial progress',
  async () => {
    const pg = await openRealPostgres(url ?? '', 'video_sweep_retry');
    const store = memoryMediaStore();
    const clients: PoolClient[] = [];
    const stops: ReturnType<typeof startVideoSweep>[] = [];
    let deletion: ReturnType<typeof watchDeletion> | undefined;
    try {
      const { db } = pg;
      const { kept, discarded, unavailable } = await videosInStorage(db, store);
      const watch = watchDeletion(store, unavailable.storageKey);
      deletion = watch;
      const reachedRound = async (number: number) => {
        await expect.poll(watch.unavailableAttempts).toBeGreaterThanOrEqual(number);
        // Drain both workers' queued claims while the storage call still holds the winner.
        await Promise.all(clients.map((client) => client.query('select 1')));
      };
      for (const _worker of [1, 2]) {
        clients.push(await pg.pool.connect());
      }
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      for (const client of clients) {
        stops.push(startVideoSweep(drizzle(client, { schema }), store, () => undefined));
      }

      await reachedRound(1);
      watch.rounds[0].resolve();
      const partial = await jobWithOutcome(db, 'partly');
      expect(partial.failures).toBe(1);
      expect(await requestRetry(db, JOB, partial.runId)).toBe('refused');
      expect(store.keys().toSorted()).toEqual([kept.storageKey, unavailable.storageKey].sort());
      const afterPartial = await db.select().from(schema.videos);
      expect(afterPartial).toHaveLength(2);
      expect(afterPartial).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: kept.id, state: 'ready' }),
          expect.objectContaining({ id: unavailable.id, state: 'deleting' }),
        ]),
      );

      await vi.advanceTimersByTimeAsync(SWEEP_MS);
      await reachedRound(2);
      watch.rounds[1].resolve();
      const failed = await jobWithOutcome(db, 'failed');
      expect(failed).toMatchObject({ failures: 1, retryRunId: null });
      expect(failed.runId).not.toBe(partial.runId);
      const requested = await Promise.all(
        clients.map((client) => requestRetry(drizzle(client, { schema }), JOB, failed.runId)),
      );
      expect(requested.sort()).toEqual(['already_requested', 'requested']);

      await vi.advanceTimersByTimeAsync(RETRY_MS);
      await reachedRound(3);
      expect(await current(db)).toMatchObject({ outcome: 'running', retryRunId: failed.runId });
      watch.rounds[2].resolve();
      const worked = await jobWithOutcome(db, 'worked');
      expect(worked).toMatchObject({
        failures: 0,
        retryRunId: null,
        lastSuccess: expect.any(Date),
      });
      expect(worked.runId).not.toBe(failed.runId);
      expect(await requestRetry(db, JOB, failed.runId)).toBe('refused');
      await vi.advanceTimersByTimeAsync(RETRY_MS);
      await Promise.all(stops.map((stop) => stop()));
      expect((await current(db))?.runId).toBe(worked.runId);
      expect(watch.attempts.toSorted()).toEqual(
        [
          discarded.storageKey,
          unavailable.storageKey,
          unavailable.storageKey,
          unavailable.storageKey,
        ].sort(),
      );
      expect(store.keys()).toEqual([kept.storageKey]);
      expect(await db.select().from(schema.videos)).toMatchObject([
        { id: kept.id, state: 'ready' },
      ]);
    } finally {
      deletion?.rounds.forEach(({ resolve }) => resolve());
      await Promise.all(stops.map((stop) => stop()));
      vi.useRealTimers();
      clients.forEach((client) => client.release());
      await pg.close();
    }
  },
  30_000,
);
