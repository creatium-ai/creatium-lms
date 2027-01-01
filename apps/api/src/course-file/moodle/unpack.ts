import { PassThrough, pipeline, Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { type RawBody } from '../../http/raw-body.js';
import { PackageRefused } from '../../scorm/package/problems.js';

const GZIP_START = Buffer.from([0x1f, 0x8b]);

const isDamaged = (err: unknown): boolean =>
  String((err as NodeJS.ErrnoException | null)?.code).startsWith('Z_');

async function* gunzipped(chunks: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  const gunzip = createGunzip();
  // What goes wrong is thrown where `gunzip` is read.
  pipeline(Readable.from(chunks), gunzip, () => undefined);
  try {
    yield* gunzip as AsyncIterable<Buffer>;
  } catch (err) {
    throw isDamaged(err)
      ? new PackageRefused({ code: 'not_a_zip', message: 'The backup is damaged' }, err)
      : err;
  }
}

/** Unpacks what starts as gzip does, and passes on anything else as it is. */
async function* unpacked(source: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  const chunks = source[Symbol.asyncIterator]();
  let start = Buffer.alloc(0);
  while (start.length < GZIP_START.length) {
    const next = await chunks.next();
    if (next.done) {
      break;
    }
    start = Buffer.concat([start, next.value]);
  }
  async function* whole(): AsyncGenerator<Buffer> {
    yield start;
    yield* { [Symbol.asyncIterator]: () => chunks };
  }
  yield* start.subarray(0, GZIP_START.length).equals(GZIP_START) ? gunzipped(whole()) : whole();
}

/**
 * A Moodle backup is a tar, packed as one. It is unpacked while it arrives, so only one file of it
 * is ever on the disk, and the limit on an upload holds for what it unpacks to.
 */
export const unpackedBody = (raw: RawBody): RawBody => ({
  length: raw.length,
  open: (via = new PassThrough()) => {
    pipeline(raw.open(), unpacked, via, () => undefined);
    return via;
  },
});
