import { type Readable } from 'node:stream';
import { type ZipListing } from '../scorm/package/zip.js';
import { refusedFile } from './refused.js';

/** The files of an upload by name, so that whoever reads one also says how large it may be. */
export class Files {
  private readonly byName: ReadonlyMap<string, ZipListing['files'][number]>;

  constructor(readonly listing: ZipListing) {
    this.byName = new Map(listing.files.map((file) => [file.name, file]));
  }

  sizeOf(name: string): number {
    return this.of(name).size;
  }

  /** All of one small file, checked against its size and checksum. */
  async read(name: string, maxBytes: number): Promise<Buffer> {
    const file = this.of(name);
    if (file.size > maxBytes) {
      throw refusedFile('This file in the course file is too large', name);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of this.listing.open(file)) {
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks);
  }

  async json(name: string, maxBytes: number): Promise<unknown> {
    const bytes = await this.read(name, maxBytes);
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      throw refusedFile('This file in the course file is not JSON', name);
    }
  }

  open = (name: string): Readable => this.listing.open(this.of(name));

  has = (name: string): boolean => this.byName.has(name);

  private of(name: string) {
    const file = this.byName.get(name);
    if (!file) {
      throw refusedFile('This file is missing in the course file', name);
    }
    return file;
  }
}
