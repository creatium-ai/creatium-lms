import { open } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { listZip, type ZipListing } from '../../scorm/package/zip.js';
import { type ByteSource } from '../../videos/probe/source.js';
import { Files } from '../files.js';
import { COURSE_FILE_LIMITS } from '../limits.js';
import { listTar } from './tar.js';

const ZIP_START = 'PK';
/** A packed file up to this size is unpacked into memory to look at it. */
const MAX_IN_MEMORY = 64 * 1024 ** 2;

/** Older Moodles make a zip, and so do newer ones that were told to. */
async function isZip(path: string): Promise<boolean> {
  const file = await open(path, 'r');
  try {
    const { buffer: start } = await file.read(Buffer.alloc(ZIP_START.length), 0);
    return start.toString('latin1') === ZIP_START;
  } finally {
    await file.close();
  }
}

/** The files of a backup by name, and a way to look into one of them. */
export class Archive extends Files {
  private constructor(
    private readonly path: string,
    listing: ZipListing,
  ) {
    super(listing);
  }

  static async open(path: string): Promise<Archive> {
    const list = (await isZip(path)) ? listZip : listTar;
    return new Archive(path, await list(path, COURSE_FILE_LIMITS));
  }

  /** What `look` says of a file. Undefined for one that is packed and too large to look at. */
  async lookAt<T>(name: string, look: (source: ByteSource) => Promise<T>): Promise<T | undefined> {
    const file = this.entry(name);
    const { size, deflated, dataStart } = file;
    if (deflated) {
      if (size > MAX_IN_MEMORY) {
        return undefined;
      }
      const all = await buffer(this.listing.open(file));
      const read = (start: number, length: number) =>
        Promise.resolve(all.subarray(start, start + length));
      return look({ size, read });
    }
    const handle = await open(this.path, 'r');
    try {
      const read = async (start: number, length: number) => {
        const part = await handle.read(Buffer.alloc(length), 0, length, dataStart + start);
        return part.buffer.subarray(0, part.bytesRead);
      };
      return await look({ size, read });
    } finally {
      await handle.close();
    }
  }
}
