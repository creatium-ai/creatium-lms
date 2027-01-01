import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { type MediaStore } from '../storage/media-store.js';

/**
 * Storage takes no part below 5 MiB but the last, and some storage wants them all of one size. So
 * much of a file is in memory at once.
 */
const PART_BYTES = 8 * 1024 ** 2;

export interface Written {
  /** SHA-256 of all of it. */
  digest: string;
  byteSize: number;
}

async function* partsOf(bytes: AsyncIterable<Buffer>, size: number): AsyncGenerator<Buffer> {
  let held: Buffer[] = [];
  let length = 0;
  for await (const chunk of bytes) {
    held.push(chunk);
    length += chunk.length;
    if (length < size) {
      continue;
    }
    let rest = Buffer.concat(held);
    for (; rest.length >= size; rest = rest.subarray(size)) {
      yield rest.subarray(0, size);
    }
    held = [rest];
    length = rest.length;
  }
  if (length > 0) {
    yield Buffer.concat(held);
  }
}

/** Where a file goes, part by part. */
export interface Upload {
  store: MediaStore;
  key: string;
  uploadId: string;
  /** Ends when the server stops. */
  stopping: AbortSignal;
}

/** Sends a file of unknown length to storage. It is not there until `finishUpload`. */
export async function sendParts(
  { store, key, uploadId, stopping }: Upload,
  bytes: AsyncIterable<Buffer>,
  partBytes = PART_BYTES,
): Promise<Written> {
  const hash = createHash('sha256');
  let byteSize = 0;
  let number = 0;
  for await (const part of partsOf(bytes, partBytes)) {
    stopping.throwIfAborted();
    hash.update(part);
    byteSize += part.length;
    number += 1;
    await store.putPart(key, uploadId, number, {
      body: Readable.from([part], { objectMode: false }),
      length: part.length,
    });
  }
  return { digest: hash.digest('hex'), byteSize };
}

/** Makes one file of the parts, and throws when storage has another number of bytes than we sent. */
export async function finishUpload(
  { store, key, uploadId }: Upload,
  { byteSize }: Written,
): Promise<void> {
  const parts = (await store.parts(key, uploadId)) ?? [];
  const stored = parts.reduce((sum, part) => sum + part.byteSize, 0);
  if (stored !== byteSize || !(await store.complete(key, uploadId, parts))) {
    throw new Error('storage does not have all of an automatic course file');
  }
}
