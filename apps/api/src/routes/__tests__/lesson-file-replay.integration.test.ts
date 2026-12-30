import { randomUUID } from 'node:crypto';
import { LessonFile } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { DAYS_AGO, seedLessonFile } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openRealWorld, POSTGRES_URL } from '../../__tests__/at-once.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { pdf } from '../../lesson-files/__tests__/file-bytes.js';
import { sweepLessonFiles } from '../../lesson-files/sweep.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';

const store = memoryMediaStore();
const FILE_NAME = 'Safety rules.pdf';
const ORIGINAL = pdf('First lesson');
const DIFFERENT = pdf('Other lesson');

let w: World;
let author: Actor;

beforeAll(async () => {
  const options = { media: store, lessonFileMaxBytes: 200_000 };
  w = POSTGRES_URL ? await openRealWorld('lesson_file_replay', options) : await openWorld(options);
  author = await w.actor(['author']);
});
afterAll(() => w.close());
afterEach(() => vi.unstubAllEnvs());

const upload = (as: Actor, key: string, file = ORIGINAL, fileName = FILE_NAME) =>
  as.upload(
    `/lesson-files?${new URLSearchParams({ key, fileName })}`,
    file,
    'application/octet-stream',
    'post',
  );

const kept = (res: Awaited<ReturnType<typeof upload>>) => {
  expect(res.status).toBe(201);
  return LessonFile.parse(res.body);
};

const stored = async () => [store.keys().length, await w.db.$count(schema.lessonFiles)];

describe('repeating one file upload', () => {
  it('rejects a changed filename and a changed size without a new reservation', async () => {
    const key = randomUUID();
    kept(await upload(author, key));
    const before = await stored();
    expect((await upload(author, key, ORIGINAL, 'Changed.pdf')).status).toBe(409);
    expect((await upload(author, key, pdf('Longer content here'))).status).toBe(409);
    expect(await stored()).toEqual(before);
  });

  it.each([
    ['storing', 'upload_in_progress'],
    ['deleting', 'upload_selection_changed'],
  ] as const)('distinguishes a %s upload without recreating it', async (state, path) => {
    const key = randomUUID();
    const { fileId } = kept(await upload(author, key));
    await w.db
      .update(schema.lessonFiles)
      .set({ state, readyAt: null, contentType: null })
      .where(eq(schema.lessonFiles.id, fileId));
    const before = await stored();
    const retry = await upload(author, key);
    expect(retry.status).toBe(409);
    expect(retry.body).toMatchObject({ error: { code: 'conflict', details: [{ path }] } });
    expect(await stored()).toEqual(before);
  });

  it.runIf(POSTGRES_URL)('reserves only once for two simultaneous requests', async () => {
    const key = randomUUID();
    const before = await stored();
    const responses = await Promise.all([upload(author, key), upload(author, key)]);
    const successes = responses.filter((res) => res.status === 201).map(kept);
    expect(new Set(successes.map((file) => file.fileId)).size).toBe(1);
    for (const response of responses) {
      expect([201, 409]).toContain(response.status);
    }
    expect(await stored()).toEqual(before.map((n) => n + 1));
  });

  it('returns the original file after the first answer was lost', async () => {
    const key = randomUUID();
    const earlier = kept(await upload(author, key));
    await seedLessonFile(w.db, w.org, { byteSize: 1024 ** 2 });
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const before = await stored();
    expect(kept(await upload(author, key))).toEqual(earlier);
    expect((await upload(author, randomUUID())).status).toBe(409);
    expect(await stored()).toEqual(before);
  });

  it('never accepts different same-size bytes under the same key', async () => {
    const key = randomUUID();
    expect(DIFFERENT.byteLength).toBe(ORIGINAL.byteLength);
    const earlier = kept(await upload(author, key));
    const before = await stored();
    expect((await upload(author, key, DIFFERENT)).status).toBe(409);
    expect(await stored()).toEqual(before);
    expect(kept(await upload(author, key))).toEqual(earlier);
  });

  it('keeps a deliberate new upload and a different author or company independent', async () => {
    const key = randomUUID();
    const other = await w.actor(['author']);
    const anotherCompany = await w.actor(['author'], w.otherOrg);
    const ids = [
      kept(await upload(author, key)).fileId,
      kept(await upload(author, randomUUID())).fileId,
      kept(await upload(other, key)).fileId,
      kept(await upload(anotherCompany, key)).fileId,
    ];
    expect(new Set(ids).size).toBe(4);
  });
});
async function byName(fileName: string) {
  return await w.db
    .select()
    .from(schema.lessonFiles)
    .where(eq(schema.lessonFiles.fileName, fileName));
}

it.each(['before storage receives bytes', 'after storage has accepted bytes'] as const)(
  'failed first PUT %s leaves a terminal same-key selection',
  async (where) => {
    const key = randomUUID();
    const fileName = where + '.pdf';
    const before = await stored();
    const put = store.put.bind(store);
    const didPut = vi.spyOn(store, 'put').mockImplementationOnce(async (...args) => {
      if (where === 'after storage has accepted bytes') {
        await put(...args);
      }
      throw new Error('Synthetic PUT link failure');
    });
    try {
      const failed = await upload(author, key, ORIGINAL, fileName);
      expect(failed.status).toBe(503);
      expect(failed.body.error).toMatchObject({
        code: 'storage_unavailable',
        details: [{ path: 'upload_selection_changed' }],
      });
      const retained = await byName(fileName);
      expect(retained).toMatchObject([{ state: 'deleting', readyAt: null }]);
      expect(retained[0]?.uploadAttemptId).toEqual(expect.any(String));
      expect(await stored()).toEqual([before[0], before[1] + 1]);
      const retry = await upload(author, key, ORIGINAL, fileName);
      expect(retry.status).toBe(409);
      expect(retry.body.error).toMatchObject({
        code: 'conflict',
        details: [{ path: 'upload_selection_changed' }],
      });
      expect(await stored()).toEqual([before[0], before[1] + 1]);
      const chosenAgain = kept(await upload(author, randomUUID(), ORIGINAL, fileName));
      expect(chosenAgain.fileId).not.toBe(retained[0]?.id);
      expect((await byName(fileName)).filter((row) => row.state === 'ready')).toHaveLength(1);
      expect(await stored()).toEqual([before[0] + 1, before[1] + 2]);
    } finally {
      didPut.mockRestore();
    }
  },
);

it('replay GET failure preserves the original ready row and bytes', async () => {
  const key = randomUUID();
  const fileName = 'Temporary replay read.pdf';
  const original = kept(await upload(author, key, ORIGINAL, fileName));
  const before = await stored();
  const rows = await byName(fileName);
  expect(rows).toMatchObject([{ id: original.fileId, state: 'ready' }]);
  const get = vi.spyOn(store, 'get').mockRejectedValueOnce(new Error('Synthetic GET failure'));
  try {
    const failed = await upload(author, key, ORIGINAL, fileName);
    expect(failed.status).toBe(503);
    expect(failed.body.error.code).toBe('storage_unavailable');
    expect(failed.body.error.details).toBeUndefined();
    expect(await byName(fileName)).toEqual(rows);
    expect(await stored()).toEqual(before);
    expect(kept(await upload(author, key, ORIGINAL, fileName))).toEqual(original);
    const storageKey = rows[0]?.storageKey;
    if (!storageKey) {
      throw new Error('Missing original storage key');
    }
    const storedObject = await store.get(storageKey);
    if (!storedObject) {
      throw new Error('Original bytes vanished');
    }
    const chunks: Buffer[] = [];
    for await (const part of storedObject.body) {
      chunks.push(Buffer.from(part));
    }
    expect(Buffer.concat(chunks)).toEqual(ORIGINAL);
    expect(await stored()).toEqual(before);
  } finally {
    get.mockRestore();
  }
});

it('first write validation GET failure can use the same key again after cleanup', async () => {
  const key = randomUUID();
  const fileName = 'Temporary validation read.pdf';
  const before = await stored();
  const get = vi
    .spyOn(store, 'get')
    .mockRejectedValueOnce(new Error('Synthetic validation read failure'));
  try {
    const failed = await upload(author, key, ORIGINAL, fileName);
    expect(failed.status).toBe(503);
    expect(failed.body.error.code).toBe('storage_unavailable');
    expect(failed.body.error.details).toBeUndefined();
    expect(await byName(fileName)).toEqual([]);
    expect(await stored()).toEqual(before);
    const recovered = kept(await upload(author, key, ORIGINAL, fileName));
    expect(await byName(fileName)).toMatchObject([{ id: recovered.fileId, state: 'ready' }]);
    expect(await stored()).toEqual([before[0] + 1, before[1] + 1]);
  } finally {
    get.mockRestore();
  }
});

async function ageForSweep(fileName: string) {
  const [row] = await byName(fileName);
  if (row?.state !== 'ready') {
    throw new Error('Expected a ready file before the sweep');
  }
  await w.db
    .update(schema.lessonFiles)
    .set({ createdAt: DAYS_AGO, readyAt: DAYS_AGO, unusedSince: DAYS_AGO })
    .where(eq(schema.lessonFiles.id, row.id));
  return row.storageKey;
}

function latch() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

it('refuses a matching retry when the sweeper removes the file during verification', async () => {
  const key = randomUUID();
  const fileName = 'Removed during retry.pdf';
  kept(await upload(author, key, ORIGINAL, fileName));
  const keysBefore = store.keys();
  const storageKey = await ageForSweep(fileName);
  const entered = latch();
  const release = latch();
  const get = store.get.bind(store);
  const read = vi.spyOn(store, 'get').mockImplementationOnce(async (requestedKey) => {
    expect(requestedKey).toBe(storageKey);
    const object = await get(requestedKey);
    expect(object).toBeDefined();
    entered.resolve();
    await release.promise;
    return object;
  });
  const retry = upload(author, key, ORIGINAL, fileName);
  try {
    await Promise.race([
      entered.promise,
      retry.then(() => {
        throw new Error('Retry ended before reading the file');
      }),
    ]);
    await sweepLessonFiles(w.db, store, () => {});
    expect(await byName(fileName)).toEqual([]);
  } finally {
    release.resolve();
    read.mockRestore();
  }
  const response = await retry;
  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({
    error: { code: 'conflict', details: [{ path: 'upload_selection_changed' }] },
  });
  expect(await byName(fileName)).toEqual([]);
  expect(store.keys()).not.toContain(storageKey);
  expect(store.keys().filter((key) => !keysBefore.includes(key))).toEqual([]);
});
