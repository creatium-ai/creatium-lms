import { Readable } from 'node:stream';
import { readJobs, schema } from '@open-lms/db';
import { DAYS_AGO, openRealPostgres, seedLessonFile } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { expect, it, vi } from 'vitest';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { startLessonFileSweep } from '../sweep.js';

const { lessonFiles, organisations } = schema;
const url = process.env.TEST_POSTGRES_URL;
const current = async (db: Awaited<ReturnType<typeof openRealPostgres>>['db']) =>
  (await readJobs(db)).find(({ name }) => name === 'lesson-files');

it.skipIf(!url)('skips an overlapping lesson-file sweep with a healthy owner', async () => {
  const pg = await openRealPostgres(url ?? '', 'lesson_file_overlap');
  const release = Promise.withResolvers<void>();
  const clients: { release: () => void }[] = [];
  let firstSweep: Promise<void> | undefined;
  try {
    const { db } = pg;
    const [org] = await db.insert(organisations).values({ name: 'Sweep overlap' }).returning();
    const id = await seedLessonFile(db, org.id);
    const [file] = await db
      .update(lessonFiles)
      .set({ createdAt: DAYS_AGO, readyAt: DAYS_AGO, unusedSince: DAYS_AGO })
      .where(eq(lessonFiles.id, id))
      .returning();
    const { storageKey } = file;
    const store = memoryMediaStore();
    await store.put(storageKey, Readable.from(['x']), {
      length: 1,
      contentType: 'application/pdf',
    });
    const deletion = store.delete.bind(store);
    const remove = vi.spyOn(store, 'delete').mockImplementationOnce(async (key) => {
      await release.promise;
      await deletion(key);
    });
    const first = await pg.pool.connect();
    clients.push(first);
    const second = await pg.pool.connect();
    clients.push(second);
    firstSweep = startLessonFileSweep(drizzle(first, { schema }), store, () => undefined)();
    await expect.poll(() => remove.mock.calls).toEqual([[storageKey]]);
    const owner = await current(db);
    expect(owner).toMatchObject({ outcome: 'running', stopped: false });
    expect(await db.select().from(lessonFiles)).toMatchObject([{ id, state: 'deleting' }]);

    await startLessonFileSweep(drizzle(second, { schema }), store, () => undefined)();
    expect(remove.mock.calls).toEqual([[storageKey]]);
    expect(await current(db)).toMatchObject({ runId: owner?.runId, outcome: 'running' });

    release.resolve();
    await firstSweep;
    expect(await current(db)).toMatchObject({ runId: owner?.runId, outcome: 'worked' });
    expect(await db.select().from(lessonFiles)).toEqual([]);
    expect(store.keys()).toEqual([]);
  } finally {
    release.resolve();
    await firstSweep;
    clients.forEach((client) => client.release());
    await pg.close();
  }
});
