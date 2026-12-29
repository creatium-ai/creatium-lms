import { Readable } from 'node:stream';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { DAYS_AGO, openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type RawBody } from '../../http/raw-body.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { sweepLessonFiles } from '../sweep.js';
import { uploadLessonFile } from '../upload.js';
import { pdf } from './file-bytes.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** An upload that arrives whole. */
const arriving = (bytes: Buffer): RawBody => ({
  length: bytes.length,
  open: (via) => Readable.from([bytes]).pipe(via!),
});

/** The database, but the answer to the end of the upload is lost after it was written. */
function losingTheAnswer(): OpenTestDb['db'] {
  let calls = 0;
  const transaction = async (work: Parameters<OpenTestDb['db']['transaction']>[0]) => {
    calls += 1;
    const done = await t.db.transaction(work);
    if (calls === 2) {
      throw new Error('connection lost');
    }
    return done;
  };
  return Object.assign(Object.create(t.db) as OpenTestDb['db'], { transaction });
}

it('keeps the bytes of a file that was kept, though the answer was lost', async () => {
  const organisationId = await seedOrganisation(t.db);
  const store = memoryMediaStore();
  const actor = { id: null, organisationId, requestId: null };
  const upload = { store, actor, maxBytes: 10_000, log: () => undefined };
  const lost = uploadLessonFile({ ...upload, db: losingTheAnswer() }, 'a.pdf', arriving(pdf()));
  await expect(lost).rejects.toThrow('connection lost');
  const failing = () => {
    throw new Error('no room for the log');
  };
  const unlogged = uploadLessonFile(
    { ...upload, db: t.db, log: failing },
    'b.pdf',
    arriving(pdf()),
  );
  await expect(unlogged).rejects.toThrow('no room');

  const kept = await t.db.select().from(schema.lessonFiles);
  expect(kept.map(({ state }) => state)).toEqual(['ready', 'ready']);
  expect(store.keys().sort()).toEqual(kept.map(({ storageKey }) => storageKey).sort());
  await t.db.delete(schema.lessonFiles);
});

it('gives up an upload that sends nothing any more, and leaves nothing of it', async () => {
  const organisationId = await seedOrganisation(t.db);
  const store = memoryMediaStore();
  const quiet: RawBody = {
    length: 5000,
    open: (via) => {
      const sent = new Readable({ read: () => undefined });
      sent.push(pdf());
      return sent.pipe(via!);
    },
  };
  const upload = {
    db: t.db,
    store,
    actor: { id: null, organisationId, requestId: null },
    maxBytes: 10_000,
    log: () => undefined,
    maxIdleMs: 30,
  };
  await expect(uploadLessonFile(upload, 'a.pdf', quiet)).rejects.toMatchObject({
    code: 'validation_failed',
    message: 'The upload stopped arriving. Try again.',
  });
  expect(store.keys()).toEqual([]);
  expect(await t.db.$count(schema.lessonFiles)).toBe(0);
});

it('finds bytes that appear after storage seemed to fail', async () => {
  const organisationId = await seedOrganisation(t.db);
  const store = memoryMediaStore();
  let appear = () => Promise.resolve();
  const unsure = {
    ...store,
    put: async (...[key, body, options]: Parameters<typeof store.put>) => {
      const bytes = await body.toArray();
      appear = () => store.put(key, Readable.from(bytes), options);
      throw new Error('socket hang up');
    },
  };
  const actor = { id: null, organisationId, requestId: null };
  const log = () => undefined;
  const upload = { db: t.db, store: unsure, actor, maxBytes: 10_000, log };
  await expect(uploadLessonFile(upload, 'a.pdf', arriving(pdf()))).rejects.toMatchObject({
    code: 'storage_unavailable',
  });
  await appear();
  await sweepLessonFiles(t.db, store, log);
  expect(await t.db.$count(schema.lessonFiles)).toBe(1);
  await t.db.update(schema.lessonFiles).set({ unusedSince: DAYS_AGO });
  await sweepLessonFiles(t.db, store, log);
  expect(store.keys()).toEqual([]);
  expect(await t.db.$count(schema.lessonFiles)).toBe(0);
});

it('leaves no bytes when the row went while storage was busy', async () => {
  const organisationId = await seedOrganisation(t.db);
  const store = memoryMediaStore();
  const slow = {
    ...store,
    put: async (...given: Parameters<typeof store.put>) => {
      await store.put(...given);
      // The sweep, or a move that ended and took the empty company away.
      await t.db.delete(schema.lessonFiles);
    },
  };
  const actor = { id: null, organisationId, requestId: null };
  const upload = { db: t.db, store: slow, actor, maxBytes: 10_000, log: () => undefined };
  await expect(uploadLessonFile(upload, 'a.pdf', arriving(pdf()))).rejects.toMatchObject({
    code: 'conflict',
  });
  expect(store.keys()).toEqual([]);
});
