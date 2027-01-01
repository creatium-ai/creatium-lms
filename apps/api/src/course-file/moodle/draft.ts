import { Readable } from 'node:stream';
import { type PageDoc } from '@open-lms/contracts';
import { type PackageFile, type ZipListing } from '../../scorm/package/zip.js';
import { COURSE_JSON, type CourseFile, lessonsOf } from '../format.js';
import { pageName } from '../names.js';
import { picturesIn } from '../pages.js';
import { type Archive } from './archive.js';

type Source = { bytes: Buffer } | { path: string };

const written = (name: string, size: number): PackageFile => ({
  name,
  size,
  packedSize: size,
  deflated: false,
  crc32: 0,
  headerOffset: 0,
  dataStart: 0,
});

/**
 * The files of a course file, put together from a backup. Only the course and its pages are in
 * memory: what was uploaded to Moodle is read from the backup each time.
 */
export class DraftFiles {
  private readonly sources = new Map<string, Source>();
  /** Each page with the pictures in it. */
  private readonly pages = new Map<string, string[]>();

  constructor(private readonly archive: Archive) {}

  /** Returns the name of the page in the course file. */
  addPage(doc: PageDoc): string {
    const name = pageName(this.pages.size + 1);
    this.pages.set(name, picturesIn(doc));
    this.sources.set(name, { bytes: Buffer.from(JSON.stringify(doc)) });
    return name;
  }

  addBytes(name: string, bytes: Buffer): void {
    this.sources.set(name, { bytes });
  }

  /** A file that is in the backup at `path`. */
  addStored(name: string, path: string): void {
    this.sources.set(name, { path });
  }

  /** A picture of a text that became no page is not one of them. */
  private namesIn(course: CourseFile): Set<string> {
    const names = lessonsOf(course).flatMap(({ content }) => {
      if (content.kind === 'page') {
        return [content.page, ...(this.pages.get(content.page) ?? [])];
      }
      return 'file' in content ? [content.file] : [];
    });
    return new Set([COURSE_JSON, ...names]);
  }

  /** All of it, as if it had come as the zip of a course. */
  listing(course: CourseFile): ZipListing {
    this.addBytes(COURSE_JSON, Buffer.from(JSON.stringify(course)));
    const names = this.namesIn(course);
    const sourceOf = (name: string) => this.sources.get(name) ?? { bytes: Buffer.alloc(0) };
    return {
      files: [...names].map((name) => {
        const source = sourceOf(name);
        return 'path' in source
          ? { ...this.archive.entry(source.path), name }
          : written(name, source.bytes.length);
      }),
      open: ({ name }) => {
        const source = sourceOf(name);
        return 'path' in source ? this.archive.open(source.path) : Readable.from([source.bytes]);
      },
    };
  }
}
