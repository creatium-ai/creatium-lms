import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { expect, it } from 'vitest';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { finishUpload, sendParts } from '../write.js';

const KEY = 'course-backups/one';

async function started() {
  const store = memoryMediaStore();
  const uploadId = await store.start(KEY);
  const stopping = new AbortController();
  return { upload: { store, key: KEY, uploadId, stopping: stopping.signal }, store, stopping };
}
/** As a zip comes: in pieces of any size. */
const pieces = (sizes: readonly number[]) =>
  Readable.from(sizes.map((size, at) => Buffer.alloc(size, 97 + at)));

it.each([[[3, 1, 25, 2]], [[10, 10]], [[4]]])(
  'sends parts of one size, and all of it (%j)',
  async (sizes) => {
    const { upload, store } = await started();
    const written = await sendParts(upload, pieces(sizes), 10);
    const parts = (await store.parts(KEY, upload.uploadId)) ?? [];
    expect(parts.slice(0, -1).every(({ byteSize }) => byteSize === 10)).toBe(true);
    expect(store.keys()).toEqual([]);
    await finishUpload(upload, written);
    const whole = await buffer(pieces(sizes));
    const object = await store.get(KEY);
    expect(object && (await buffer(object.body)).equals(whole)).toBe(true);
    expect(written).toEqual({
      digest: createHash('sha256').update(whole).digest('hex'),
      byteSize: whole.length,
    });
  },
);

it('makes no file when storage does not have all of it', async () => {
  const { upload, store } = await started();
  const written = await sendParts(upload, pieces([5]), 10);
  await expect(finishUpload(upload, { ...written, byteSize: 6 })).rejects.toThrow('does not have');
  expect(store.keys()).toEqual([]);
});

it('stops between two parts when the server does', async () => {
  const { upload, store, stopping } = await started();
  stopping.abort();
  await expect(sendParts(upload, pieces([30]), 10)).rejects.toThrow();
  expect(await store.parts(KEY, upload.uploadId)).toEqual([]);
});
