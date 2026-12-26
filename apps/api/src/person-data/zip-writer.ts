import { once } from 'node:events';
import { crc32, createDeflateRaw } from 'node:zlib';

/** A file being written into a ZIP. */
export interface ZipEntry {
  write(text: string): Promise<void>;
}

export interface ZipWriter {
  /** Starts a file. Several can be written at the same time; they stand in the order they began. */
  file(name: string): ZipEntry;
  /** The whole ZIP, in pieces. */
  finish(): Promise<Buffer[]>;
}

interface Packed {
  name: string;
  crc: number;
  size: number;
  pieces: Buffer[];
  end: () => Promise<void>;
}

// PKWARE's APPNOTE, 4.3.7, 4.3.12 and 4.3.16. Nothing here is ever near 4 GB, so no ZIP64.
const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const VERSION = 20;
const DEFLATE = 8;
const MOST_BYTES = 0xffffffff;

/** A date and a time as DOS kept them, two bytes each. */
function dosTime(at: Date): number {
  const date =
    ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const time =
    (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | Math.floor(at.getUTCSeconds() / 2);
  return ((date << 16) | time) >>> 0;
}

/** Little-endian numbers one after the other, each with its length in bytes. */
function bytes(...fields: [value: number, length: 2 | 4][]): Buffer {
  const all = Buffer.alloc(fields.reduce((sum, [, length]) => sum + length, 0));
  let at = 0;
  for (const [value, length] of fields) {
    at = all.writeUIntLE(value, at, length);
  }
  return all;
}

const lengthOf = (pieces: readonly Buffer[]): number =>
  pieces.reduce((sum, piece) => sum + piece.length, 0);

/** What the header beside a file and the list at the end both say of it. */
const described = ({ crc, size, pieces, name }: Packed, time: number): Buffer =>
  bytes(
    [VERSION, 2],
    [0, 2],
    [DEFLATE, 2],
    [time, 4],
    [crc, 4],
    [lengthOf(pieces), 4],
    [size, 4],
    [name.length, 2],
    [0, 2],
  );

function joined(files: readonly Packed[], time: number): Buffer[] {
  const out: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'ascii');
    const about = described(file, time);
    const head = Buffer.concat([bytes([LOCAL, 4]), about, name]);
    const where = bytes([0, 2], [0, 2], [0, 2], [0, 4], [at, 4]);
    list.push(Buffer.concat([bytes([CENTRAL, 4], [VERSION, 2]), about, where, name]));
    out.push(head, ...file.pieces);
    at += head.length + lengthOf(file.pieces);
  }
  const end = bytes(
    [END, 4],
    [0, 4],
    [files.length, 2],
    [files.length, 2],
    [lengthOf(list), 4],
    [at, 4],
    [0, 2],
  );
  return [...out, ...list, end];
}

function packed(name: string): { file: Packed; entry: ZipEntry } {
  const deflate = createDeflateRaw();
  const end = async () => {
    const done = once(deflate, 'end');
    deflate.end();
    await done;
  };
  const file: Packed = { name, crc: 0, size: 0, pieces: [], end };
  deflate.on('data', (piece: Buffer) => file.pieces.push(piece));
  const write = (text: string) => {
    const content = Buffer.from(text, 'utf8');
    file.crc = crc32(content, file.crc);
    file.size += content.length;
    return new Promise<void>((resolve, reject) => {
      deflate.write(content, (err) => (err ? reject(err) : resolve()));
    });
  };
  return { file, entry: { write } };
}

/** Writes text files into a ZIP. Only what is packed already is kept, never a file as a whole. */
export function zipWriter(at: Date): ZipWriter {
  const files: Packed[] = [];
  return {
    file(name) {
      const { file, entry } = packed(name);
      files.push(file);
      return entry;
    },
    async finish() {
      for (const file of files) {
        await file.end();
      }
      const pieces = joined(files, dosTime(at));
      if (lengthOf(pieces) > MOST_BYTES || files.some(({ size }) => size > MOST_BYTES)) {
        throw new Error('This is too much for a ZIP file');
      }
      return pieces;
    },
  };
}
