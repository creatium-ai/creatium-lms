import { type Readable } from 'node:stream';
import { type ObjectStore } from '../storage/object-store.js';
import { storageUnavailable } from '../videos/storage-errors.js';

/** Opened only when its turn comes, and closed as soon as nobody waits for it. */
export async function* storedBytes(
  store: ObjectStore | undefined,
  gone: AbortSignal,
  key: string,
): AsyncGenerator<Buffer> {
  const object = await store?.get(key, undefined, gone);
  if (!object) {
    throw storageUnavailable(new Error('a file of the course is missing from storage'));
  }
  const { body } = object;
  const close = (): Readable => body.destroy();
  gone.addEventListener('abort', close, { once: true });
  try {
    gone.throwIfAborted();
    yield* body as AsyncIterable<Buffer>;
  } finally {
    gone.removeEventListener('abort', close);
    body.destroy();
  }
}
