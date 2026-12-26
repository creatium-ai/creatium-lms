import { once } from 'node:events';
import { crc32, createDeflateRaw } from 'node:zlib';
import { ApiError } from '../errors.js';
import { bytes, CENTRAL, endRecord, LOCAL, VERSION } from '../zip/records.js';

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

const DEFLATE = 8;
const MOST_BYTES = 0xffffffff;
/** What is packed waits in memory until all of it is read, so this is what one ZIP can take there. */
const MOST_PACKED = 50 * 1024 * 1024;

/** A date and a time as DOS kept them, two bytes each. */
function dosTime(at: Date): number {
  const date =
    ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const time =
    (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | Math.floor(at.getUTCSeconds() / 2);
  return ((date << 16) | time) >>> 0;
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
  return [...out, ...list, endRecord(files.length, lengthOf(list), at)];
}

/** Counts what all files of a ZIP hold so far. `check` throws once it is more than fits. */
function room(most: number) {
  let taken = 0;
  return {
    take: (length: number) => {
      taken += length;
    },
    /** `size`: of one file before it was packed. */
    check: (size = 0) => {
      if (taken > most || size > MOST_BYTES) {
        throw new ApiError('payload_too_large', 'There is more data than one file can hold');
      }
    },
  };
}
type Room = ReturnType<typeof room>;

function packed(name: string, { take, check }: Room): { file: Packed; entry: ZipEntry } {
  const deflate = createDeflateRaw();
  const end = async () => {
    const done = once(deflate, 'end');
    deflate.end();
    await done;
  };
  const file: Packed = { name, crc: 0, size: 0, pieces: [], end };
  deflate.on('data', (piece: Buffer) => {
    file.pieces.push(piece);
    take(piece.length);
  });
  const write = async (text: string) => {
    const content = Buffer.from(text, 'utf8');
    file.crc = crc32(content, file.crc);
    file.size += content.length;
    await new Promise<void>((resolve, reject) => {
      deflate.write(content, (err) => (err ? reject(err) : resolve()));
    });
    check(file.size);
  };
  return { file, entry: { write } };
}

/**
 * Writes text files into a ZIP. Only what is packed already is kept, never a file as a whole. Over
 * `most` bytes a write throws, so the rest isn't read for nothing, and so does `finish`.
 */
export function zipWriter(at: Date, most = MOST_PACKED): ZipWriter {
  const files: Packed[] = [];
  const left = room(most);
  return {
    file(name) {
      const { file, entry } = packed(name, left);
      files.push(file);
      return entry;
    },
    async finish() {
      for (const file of files) {
        await file.end();
        // The packer keeps some until its end, and all of a short file.
        left.check(file.size);
      }
      const pieces = joined(files, dosTime(at));
      // With what stands around the files.
      left.take(lengthOf(pieces) - files.reduce((sum, file) => sum + lengthOf(file.pieces), 0));
      left.check();
      return pieces;
    },
  };
}
