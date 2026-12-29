import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { memoryMediaStore } from '../memory-multipart.js';
import { type StoredObject } from '../object-store.js';
import { storedFile } from '../read-range.js';

const KB = 1024;
const SIZE = 1024 * KB;

/** Gives a KB at a time, and counts them. */
function counted() {
  let given = 0;
  const body = new Readable({
    highWaterMark: 1,
    read() {
      given += 1;
      this.push(given > SIZE / KB ? null : Buffer.alloc(KB, given % 256));
    },
  });
  return { body, given: () => given };
}

function reading(answer: Partial<StoredObject>) {
  const store = memoryMediaStore();
  const all = { length: SIZE, totalLength: SIZE, contentType: 'x/y', body: Readable.from([]) };
  vi.spyOn(store, 'get').mockResolvedValue({ ...all, ...answer });
  return storedFile(store, 'k', SIZE);
}

it('reads the part that was asked for', async () => {
  const store = memoryMediaStore();
  await store.put('k', Readable.from(['0123456789']), { length: 10, contentType: 'x/y' });
  const file = storedFile(store, 'k', 10);
  expect((await file.read(2, 3)).toString()).toBe('234');
  expect((await file.read(0, 10)).toString()).toBe('0123456789');
  expect(await file.read(5, 0)).toHaveLength(0);
});

it.each([
  ['sends the whole file in place of a part', {}],
  ['sends another part', { length: 4 * KB, range: { start: 0, end: 4 * KB - 1 } }],
  ['sends a shorter part', { length: KB, range: { start: 8 * KB, end: 9 * KB - 1 } }],
  // It says that it is the part, and does not end.
  ['sends more than it says', { length: 4 * KB, range: { start: 8 * KB, end: 12 * KB - 1 } }],
])('lets go of storage that %s, and never holds more than was asked', async (_, answer) => {
  const { body, given } = counted();
  await expect(reading({ ...answer, body }).read(8 * KB, 4 * KB)).rejects.toMatchObject({
    code: 'storage_unavailable',
  });
  expect(body.destroyed).toBe(true);
  expect(given()).toBeLessThan(10);
});

it('says that storage failed when the object is not there, or ends too soon', async () => {
  const failed = { code: 'storage_unavailable' };
  await expect(storedFile(memoryMediaStore(), 'k', 10).read(0, 5)).rejects.toMatchObject(failed);
  const range = { start: 0, end: 9 };
  const short = reading({ length: 10, range, body: Readable.from([Buffer.alloc(4)]) });
  await expect(short.read(0, 10)).rejects.toMatchObject(failed);
});
