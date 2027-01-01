import { readFile } from 'node:fs/promises';
import { PassThrough, Readable, type Transform } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type RawBody } from '../../../http/raw-body.js';
import { receiveUpload } from '../../../scorm/package/receive.js';
import { unpackedBody } from '../unpack.js';

const MIB = 1024 ** 2;

/** A body that comes in pieces of this size. */
function bodyOf(bytes: Buffer, piece = bytes.length || 1): RawBody {
  const pieces: Buffer[] = [];
  for (let at = 0; at < bytes.length; at += piece) {
    pieces.push(bytes.subarray(at, at + piece));
  }
  const open = (via: Transform = new PassThrough()) => Readable.from(pieces).pipe(via);
  return { length: bytes.length, open };
}

async function received(body: RawBody): Promise<Buffer> {
  const upload = await receiveUpload(unpackedBody(body), { maxBytes: MIB, owner: 'one' });
  try {
    return await readFile(upload.path);
  } finally {
    await upload.discard();
  }
}

describe('a backup on its way in', () => {
  it.each([1, 7, 4096])('is unpacked as it arrives, in pieces of %i bytes', async (piece) => {
    const text = Buffer.from('a backup '.repeat(500));
    expect(await received(bodyOf(gzipSync(text), piece))).toEqual(text);
  });

  it('stays as it is when nothing packed it', async () => {
    expect(await received(bodyOf(Buffer.from('PK and more'), 1))).toEqual(
      Buffer.from('PK and more'),
    );
    expect(await received(bodyOf(Buffer.from('P')))).toEqual(Buffer.from('P'));
  });

  it('is stopped once it unpacks to more than an upload may have', async () => {
    const bomb = gzipSync(Buffer.alloc(20 * MIB));
    expect(bomb.length).toBeLessThan(MIB);
    await expect(received(bodyOf(bomb))).rejects.toMatchObject({ code: 'too_large' });
  });

  it('is refused when it is damaged or cut off', async () => {
    const whole = gzipSync(Buffer.from('a backup '.repeat(500)));
    const damaged = Buffer.concat([whole.subarray(0, 12), Buffer.alloc(40, 0xff)]);
    for (const bytes of [whole.subarray(0, -12), damaged]) {
      await expect(received(bodyOf(bytes))).rejects.toMatchObject({ code: 'not_a_zip' });
    }
  });
});
