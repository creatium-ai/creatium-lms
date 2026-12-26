import { crc32 } from 'node:zlib';

/** One file to go in. Its size has to be known before, its bytes only as they pass. */
export interface ZipEntry {
  name: string;
  size: number;
  bytes: AsyncIterable<Buffer> | Iterable<Buffer>;
}

const LOCAL = 0x04034b50;
const DESCRIPTOR = 0x08074b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
/** Names are UTF-8, and the checksum comes after the bytes. */
const FLAGS = 0x0808;
/** Version 2.0, and not compressed: videos, pictures and most packages would not get smaller. */
const VERSION = 20;
const STORED = 0;
/** Made on Unix, as a plain file: `unzip` on Windows misreads UTF-8 names of any other zip. */
const MADE_BY = (3 << 8) | VERSION;
const PLAIN_FILE = 0o100644 * 0x10000;
/** The first day a zip can name. When a file was made is nobody's business. */
const TIME = 0;
const DATE = 0x21;

const LOCAL_BYTES = 30;
const DESCRIPTOR_BYTES = 16;
const CENTRAL_BYTES = 46;
const END_BYTES = 22;

type Field = [value: number, bytes: 2 | 4];

function fields(...all: Field[]): Buffer {
  const buffer = Buffer.alloc(all.reduce((sum, [, bytes]) => sum + bytes, 0));
  let at = 0;
  for (const [value, bytes] of all) {
    buffer.writeUIntLE(value, at, bytes);
    at += bytes;
  }
  return buffer;
}

const shared = (crc: number, size: number, name: Buffer): Field[] => [
  [VERSION, 2],
  [FLAGS, 2],
  [STORED, 2],
  [TIME, 2],
  [DATE, 2],
  [crc, 4],
  [size, 4],
  [size, 4],
  [name.length, 2],
  [0, 2],
];

const localHeader = (name: Buffer) =>
  Buffer.concat([fields([LOCAL, 4], ...shared(0, 0, name)), name]);

const descriptor = (crc: number, size: number) =>
  fields([DESCRIPTOR, 4], [crc, 4], [size, 4], [size, 4]);

const centralHeader = (name: Buffer, crc: number, size: number, offset: number) =>
  Buffer.concat([
    fields(
      [CENTRAL, 4],
      [MADE_BY, 2],
      ...shared(crc, size, name),
      // No comment, on the first disk, and not said to be text.
      [0, 2],
      [0, 2],
      [0, 2],
      [PLAIN_FILE, 4],
      [offset, 4],
    ),
    name,
  ]);

const endRecord = (count: number, size: number, offset: number) =>
  fields([END, 4], [0, 2], [0, 2], [count, 2], [count, 2], [size, 4], [offset, 4], [0, 2]);

/** How large a zip of these becomes, to the byte. */
export const zipBytes = (entries: readonly Pick<ZipEntry, 'name' | 'size'>[]): number =>
  entries.reduce(
    (sum, { name, size }) =>
      sum + LOCAL_BYTES + DESCRIPTOR_BYTES + CENTRAL_BYTES + 2 * Buffer.byteLength(name) + size,
    END_BYTES,
  );

/** Passes the bytes of one entry on, and gives back their checksum. */
async function* counted({ name, size, bytes }: ZipEntry): AsyncGenerator<Buffer, number> {
  let checksum = 0;
  let seen = 0;
  for await (const chunk of bytes) {
    checksum = crc32(chunk, checksum);
    seen += chunk.length;
    yield chunk;
  }
  if (seen !== size) {
    throw new Error(`${name} has ${seen} bytes in place of ${size}`);
  }
  return checksum;
}

/**
 * Writes a zip as it is read, one entry after the other, so nothing of it is ever held whole. It
 * is a plain one: below 4 GiB and 65,535 entries, which whoever calls it sees to.
 */
export async function* zipOf(entries: AsyncIterable<ZipEntry>): AsyncGenerator<Buffer> {
  const directory: Buffer[] = [];
  let at = 0;
  for await (const entry of entries) {
    const name = Buffer.from(entry.name);
    const offset = at;
    const header = localHeader(name);
    yield header;
    const checksum = yield* counted(entry);
    yield descriptor(checksum, entry.size);
    directory.push(centralHeader(name, checksum, entry.size, offset));
    at += header.length + entry.size + DESCRIPTOR_BYTES;
  }
  const listed = Buffer.concat(directory);
  yield listed;
  yield endRecord(directory.length, listed.length, at);
}
