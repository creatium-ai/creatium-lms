import { type Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { halfCharacterAt, hasTooManyValues } from '../http/json-values.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { type ZipListing } from '../scorm/package/zip.js';
import { refusedFile } from './refused.js';

function parsed(bytes: Buffer, name: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw refusedFile('This file in the course file is not JSON', name);
  }
}

/** The files of an upload by name, so that whoever reads one also says how large it may be. */
export class Files {
  private readonly byName: ReadonlyMap<string, ZipListing['files'][number]>;

  constructor(readonly listing: ZipListing) {
    this.byName = new Map(listing.files.map((file) => [file.name, file]));
  }

  sizeOf(name: string): number {
    return this.entry(name).size;
  }

  /** All of one small file, checked against its size and checksum. */
  async read(name: string, maxBytes: number): Promise<Buffer> {
    const file = this.entry(name);
    if (file.size > maxBytes) {
      throw refusedFile('This file in the course file is too large', name);
    }
    try {
      return await buffer(this.listing.open(file));
    } catch (err) {
      throw err instanceof PackageRefused ? refusedFile(err.message, name) : err;
    }
  }

  async json(name: string, maxBytes: number): Promise<unknown> {
    const value = parsed(await this.read(name, maxBytes), name);
    if (hasTooManyValues(value)) {
      throw refusedFile('This file in the course file has too many values', name);
    }
    if (halfCharacterAt(value)) {
      throw refusedFile('This file in the course file has a character that is cut in half', name);
    }
    return value;
  }

  open = (name: string): Readable => this.listing.open(this.entry(name));

  has = (name: string): boolean => this.byName.has(name);

  /** How one file lies in the zip. */
  entry(name: string): ZipListing['files'][number] {
    const file = this.byName.get(name);
    if (!file) {
      throw refusedFile('This file is missing in the course file', name);
    }
    return file;
  }
}
