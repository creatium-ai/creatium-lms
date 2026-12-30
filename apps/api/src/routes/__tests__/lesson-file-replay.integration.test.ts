import { randomUUID } from 'node:crypto';
import { LessonFile } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedLessonFile } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openRealWorld, POSTGRES_URL } from '../../__tests__/at-once.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { pdf } from '../../lesson-files/__tests__/file-bytes.js';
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
