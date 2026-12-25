import { type Readable } from 'node:stream';

/** Cuts one stream into parts. Take a part to its end before asking for the next one. */
export function inParts(source: Readable, partBytes: number) {
  const chunks = source[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  let held: Buffer = Buffer.alloc(0);
  return {
    async *next(): AsyncGenerator<Buffer> {
      let wanted = partBytes;
      while (wanted > 0) {
        if (held.length === 0) {
          const { done, value } = await chunks.next();
          if (done) {
            return;
          }
          held = value;
        }
        const now = held.subarray(0, wanted);
        held = held.subarray(now.length);
        wanted -= now.length;
        yield now;
      }
    },
  };
}
