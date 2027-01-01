import { Readable } from 'node:stream';
import { readJobs, requestRetry, schema, type Database } from '@open-lms/db';
import { DAYS_AGO, openRealPostgres, seedLessonFile } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { startLessonFileSweep } from '../sweep.js';

const { lessonFiles, organisations } = schema;
const url = process.env.TEST_POSTGRES_URL;
const RETRY_MS = 60_000;

async function agedFile(db: Database) {
  const [org] = await db.insert(organisations).values({ name: 'Sweep test' }).returning();
  const id = await seedLessonFile(db, org.id);
  await db
    .update(lessonFiles)
    .set({ createdAt: DAYS_AGO, readyAt: DAYS_AGO, unusedSince: DAYS_AGO })
    .where(eq(lessonFiles.id, id));
  return { id, key: `lesson-files/${org.id}/${id}` };
}

const runOf = async (db: Database) =>
  (await readJobs(db)).find(({ name }) => name === 'lesson-files');

it.skipIf(!url)('keeps storage failures when the final lesson-file batch also fails', async () => {
  const pg = await openRealPostgres(url ?? '', 'lesson_file_counts');
  const { db, pool } = pg;
  const store = memoryMediaStore();
  const log = vi.fn();
  try {
    for (let i = 0; i < 4; i++) {
      const { key } = await agedFile(db);
      await store.put(key, Readable.from(['x']), { length: 1, contentType: 'application/pdf' });
    }
    vi.spyOn(store, 'delete')
      .mockRejectedValueOnce(new Error('Storage unavailable'))
      .mockRejectedValueOnce(new Error('Storage unavailable'));
    await pool.query(`
      create function refuse_cleanup() returns trigger language plpgsql as $$
      begin raise exception 'Batch unavailable'; end $$;
      create trigger refuse_cleanup before delete on lesson_files
      for each statement execute function refuse_cleanup()
    `);
    // Joining the immediate round avoids racing its final tracking write.
    await startLessonFileSweep(db, store, log)();
    const failed = await runOf(db);
    expect(failed).toMatchObject({ outcome: 'failed', failures: 3, lastSuccess: null });
    expect(await db.$count(lessonFiles, eq(lessonFiles.state, 'deleting'))).toBe(4);
    expect(store.keys()).toHaveLength(2);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ msg: 'lesson file sweep failed' }));
    expect(log).not.toHaveBeenCalledWith(
      expect.objectContaining({ msg: 'unused lesson files removed' }),
    );
    if (!failed) {
      throw new Error('Expected a recorded sweep failure');
    }
    await pool.query('drop trigger refuse_cleanup on lesson_files');
    expect(await requestRetry(db, 'lesson-files', failed.runId)).toBe('requested');
    await startLessonFileSweep(db, store, log)();
    expect(await runOf(db)).toMatchObject({ outcome: 'worked', failures: 0, retryRunId: null });
    expect(await db.$count(lessonFiles)).toBe(0);
    expect(store.keys()).toEqual([]);
  } finally {
    await pg.close();
  }
});

it.skipIf(!url)('retries one failed lesson-file sweep through the operator job', async () => {
  const pg = await openRealPostgres(url ?? '', 'lesson_file_sweep');
  const { db } = pg;
  const store = memoryMediaStore();
  let stop: ReturnType<typeof startLessonFileSweep> | undefined;
  try {
    const { id, key } = await agedFile(db);
    await store.put(key, Readable.from(['x']), { length: 1, contentType: 'application/pdf' });
    const remove = vi
      .spyOn(store, 'delete')
      .mockRejectedValueOnce(new Error('Storage unavailable'));
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    stop = startLessonFileSweep(db, store, () => undefined);
    await expect.poll(() => runOf(db)).toMatchObject({ outcome: 'failed', failures: 1 });
    const failed = await runOf(db);
    if (!failed) {
      throw new Error('Expected a recorded sweep failure');
    }
    expect(await db.select().from(lessonFiles)).toMatchObject([{ id, state: 'deleting' }]);
    expect(store.keys()).toEqual([key]);

    expect(await requestRetry(db, 'lesson-files', failed.runId)).toBe('requested');
    expect(await requestRetry(db, 'lesson-files', failed.runId)).toBe('already_requested');
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await expect
      .poll(() => runOf(db))
      .toMatchObject({
        outcome: 'worked',
        failures: 0,
        lastSuccess: expect.any(Date),
        retryRunId: null,
      });
    expect(await requestRetry(db, 'lesson-files', failed.runId)).toBe('refused');
    const recovered = await runOf(db);
    expect(await db.select().from(lessonFiles)).toEqual([]);
    expect(store.keys()).toEqual([]);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await stop();
    stop = undefined;
    expect((await runOf(db))?.runId).toBe(recovered?.runId);
    expect(remove.mock.calls).toEqual([[key], [key]]);
  } finally {
    await stop?.();
    vi.useRealTimers();
    await pg.close();
  }
});
