import { Readable } from 'node:stream';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type RawBody } from '../../http/raw-body.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { uploadLessonFile } from '../upload.js';
import { pdf } from './file-bytes.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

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
