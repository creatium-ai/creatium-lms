import { fromStorage, storageUnavailable } from '../videos/storage-errors.js';
import { type ByteSource } from '../videos/probe/source.js';
import { type MediaStore } from './media-store.js';
import { type ByteRange, type StoredObject } from './object-store.js';

const lengthOf = ({ start, end }: ByteRange): number => end - start + 1;

/**
 * Asks for a part of an object, and lets go of an answer that is not that part: some gateways do
 * not know ranges, and send the whole of it.
 */
export async function openRange(
  store: Pick<MediaStore, 'get'>,
  key: string,
  asked: ByteRange,
  signal?: AbortSignal,
): Promise<StoredObject> {
  const found = await fromStorage(() => store.get(key, asked, signal));
  if (!found) {
    throw storageUnavailable(new Error('a file is missing from storage'));
  }
  if (found.length !== lengthOf(asked) || (found.range?.start ?? 0) !== asked.start) {
    found.body.destroy();
    throw storageUnavailable(new Error('storage did not send the part that was asked for'));
  }
  return found;
}

/** The bytes of a part. Whatever storage says of its length, no more than that is ever held. */
async function bytesOf({ body, length }: StoredObject): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let held = 0;
  // Leaving the loop early destroys the body.
  for await (const chunk of body as AsyncIterable<Buffer>) {
    held += chunk.length;
    if (held > length) {
      break;
    }
    chunks.push(chunk);
  }
  if (held !== length) {
    throw new Error('storage sent more or less than it said');
  }
  return Buffer.concat(chunks);
}

/** Reads parts of a stored object into memory; whoever asks bounds how much. */
export const storedFile = (
  store: Pick<MediaStore, 'get'>,
  key: string,
  size: number,
): ByteSource => ({
  size,
  async read(start, length) {
    if (length === 0) {
      return Buffer.alloc(0);
    }
    const part = await openRange(store, key, { start, end: start + length - 1 });
    return fromStorage(() => bytesOf(part));
  },
});
