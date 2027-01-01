import { createReadStream } from 'node:fs';
import { type FileHandle, open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { checkedEntryName, collisionKey } from '../../scorm/package/entry-name.js';
import { type PackageLimits } from '../../scorm/package/limits.js';
import { refuse } from '../../scorm/package/problems.js';
import { type PackageFile, type ZipListing } from '../../scorm/package/zip.js';

const BLOCK = 512;
/** Where each part of a header starts and ends. */
const NAME = [0, 100] as const;
const SIZE = [124, 136] as const;
const CHECKSUM = [148, 156] as const;
const KIND = 156;
const MAGIC = [257, 263] as const;
const PREFIX = [345, 500] as const;
const OCTAL = /^[0-7]{1,11}$/;
const SPACE = 0x20;
const FILE_KINDS = ['', '0'];
const FOLDER_KIND = '5';
const NOT_A_BACKUP = 'The file is not a Moodle backup, or it is damaged';

const strictUtf8 = new TextDecoder('utf-8', { fatal: true });

const damaged = (): never => refuse('not_a_zip', NOT_A_BACKUP);

/** The text up to its first NUL. */
function textIn(header: Buffer, [from, to]: readonly [number, number]): string {
  const part = header.subarray(from, to);
  const end = part.indexOf(0);
  try {
    return strictUtf8.decode(end === -1 ? part : part.subarray(0, end));
  } catch {
    return damaged();
  }
}

function numberIn(header: Buffer, place: readonly [number, number]): number {
  const text = textIn(header, place).trim();
  return OCTAL.test(text) ? Number.parseInt(text, 8) : damaged();
}

/** The sum of all bytes, with the sum itself read as spaces. */
function isWhole(header: Buffer): boolean {
  const [from, to] = CHECKSUM;
  const sum = header.reduce((all, byte, at) => all + (at >= from && at < to ? SPACE : byte), 0);
  return sum === numberIn(header, CHECKSUM);
}

interface Entry {
  name: string;
  size: number;
  isFolder: boolean;
}

function entryOf(header: Buffer, limits: PackageLimits): Entry {
  if (!isWhole(header)) {
    return damaged();
  }
  const kind = textIn(header, [KIND, KIND + 1]);
  const prefix = textIn(header, MAGIC) === 'ustar' ? textIn(header, PREFIX) : '';
  const given = [prefix, textIn(header, NAME)].filter(Boolean).join('/');
  const isFolder = kind === FOLDER_KIND;
  // A link could point anywhere, and the other kinds change what the next entry says.
  if (!isFolder && !FILE_KINDS.includes(kind)) {
    return refuse('unsupported_entry', 'The backup holds something other than files', given);
  }
  const name = checkedEntryName(isFolder ? given.replace(/\/$/, '') : given, limits);
  const size = numberIn(header, SIZE);
  if (size > limits.maxFileBytes) {
    return refuse('file_too_large', 'A file in the backup is larger than allowed', name);
  }
  return { name, size, isFolder };
}

async function headerAt(tar: FileHandle, at: number): Promise<Buffer> {
  const { buffer, bytesRead } = await tar.read(Buffer.alloc(BLOCK), 0, BLOCK, at);
  return bytesRead === BLOCK ? buffer : damaged();
}

/** Whether the bytes of an entry can be read on their own, wherever it says they end. */
const isInside = (from: number, size: number, tarBytes: number): boolean => from + size <= tarBytes;

async function entriesOf(tar: FileHandle, limits: PackageLimits): Promise<PackageFile[]> {
  const { size: tarBytes } = await tar.stat();
  const files: PackageFile[] = [];
  const names = new Set<string>();
  let seen = 0;
  for (let at = 0; at < tarBytes;) {
    const header = await headerAt(tar, at);
    if (header.every((byte) => byte === 0)) {
      break;
    }
    seen += 1;
    if (seen > limits.maxFiles) {
      refuse('too_many_files', 'The backup holds more files than allowed');
    }
    const { name, size, isFolder } = entryOf(header, limits);
    const dataStart = at + BLOCK;
    if (!isInside(dataStart, size, tarBytes)) {
      damaged();
    }
    if (!isFolder) {
      if (names.has(collisionKey(name))) {
        refuse('duplicate_path', 'Two files in the backup have the same name', name);
      }
      names.add(collisionKey(name));
      const plain = { packedSize: size, deflated: false, crc32: 0 };
      files.push({ name, size, ...plain, headerOffset: at, dataStart });
    }
    at = dataStart + Math.ceil(size / BLOCK) * BLOCK;
  }
  return files;
}

/** Reads what is in a tar, under the rules of a package. Nothing in it is ever a path on the disk. */
export async function listTar(path: string, limits: PackageLimits): Promise<ZipListing> {
  const tar = await open(path, 'r');
  try {
    return {
      files: await entriesOf(tar, limits),
      open: ({ dataStart, size }) =>
        size === 0
          ? Readable.from([])
          : createReadStream(path, { start: dataStart, end: dataStart + size - 1 }),
    };
  } finally {
    await tar.close();
  }
}
