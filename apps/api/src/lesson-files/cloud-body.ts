import { PassThrough, pipeline, Readable, Transform, type TransformCallback } from 'node:stream';
import { type ReadableStream as WebStream } from 'node:stream/web';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';

const stopped = (): ApiError =>
  new ApiError('provider_unavailable', 'The file stopped arriving. Try again.');

/** Ends with an error unless exactly `length` bytes come through. */
function exactly(length: number): Transform {
  let bytes = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done: TransformCallback) {
      bytes += chunk.length;
      done(bytes > length ? stopped() : null, chunk);
    },
    flush: (done) => done(bytes === length ? null : stopped()),
  });
}

/** A file that arrives from somewhere else, in the shape of one that was sent here. */
export const cloudBody = (stream: ReadableStream<Uint8Array>, length: number | null): RawBody => ({
  length: length ?? undefined,
  open: (via = new PassThrough()) => {
    const source = Readable.fromWeb(stream as WebStream);
    // What breaks off on the way is said in one way, whatever the provider's own error holds.
    const checked = length === null ? new PassThrough() : exactly(length);
    pipeline(source, checked, (err) => (err ? via.destroy(stopped()) : undefined)).pipe(via);
    via.once('close', () => source.destroy());
    return via;
  },
});
