import { type Readable } from 'node:stream';
import {
  captionsIn,
  type CourseContents,
  type Database,
  findCoursePicture,
  findLessonPicture,
  findPage,
  type StoredFiles,
} from '@open-lms/db';
import { type ObjectStore } from '../storage/object-store.js';
import { storageUnavailable } from '../videos/storage-errors.js';
import { describe } from './describe.js';
import { COURSE_JSON } from './format.js';
import { captionsName, foldersOf, pagesOf, pictureName, videoName } from './names.js';
import { picturesIn, withPictures } from './pages.js';
import { type ZipEntry } from './zip-writer.js';

/** Where uploads are kept. Either is missing on an install that does not have them. */
export interface Stores {
  packages?: ObjectStore;
  videos?: ObjectStore;
}

export interface Source {
  db: Database;
  stores: Stores;
  /** Ends when nobody waits for the file any more. */
  gone: AbortSignal;
}

const whole = (name: string, bytes: Buffer): ZipEntry => ({
  name,
  size: bytes.length,
  bytes: [bytes],
});
const json = (name: string, value: unknown) => whole(name, Buffer.from(JSON.stringify(value)));

function found<T>(row: T | undefined, what: string): T {
  if (row === undefined) {
    throw new Error(`${what} of the course went away while its file was written`);
  }
  return row;
}

/** Opened only when its turn comes, and closed as soon as nobody waits for it. */
async function* storedBytes(
  store: ObjectStore | undefined,
  gone: AbortSignal,
  key: string,
): AsyncGenerator<Buffer> {
  const object = await store?.get(key, undefined, gone);
  if (!object) {
    throw storageUnavailable(new Error('a file of the course is missing from storage'));
  }
  const { body } = object;
  const close = (): Readable => body.destroy();
  gone.addEventListener('abort', close, { once: true });
  try {
    gone.throwIfAborted();
    yield* body as AsyncIterable<Buffer>;
  } finally {
    gone.removeEventListener('abort', close);
    body.destroy();
  }
}

const stored = (
  { stores, gone }: Source,
  kept: keyof Stores,
  key: string,
  entry: Pick<ZipEntry, 'name' | 'size'>,
): ZipEntry => ({ ...entry, bytes: storedBytes(stores[kept], gone, key) });

/** Numbers the pictures as they come up. Two pages can show the same one. */
class Pictures {
  private readonly names = new Map<string, string>();
  private count = 0;

  next(type: Parameters<typeof pictureName>[1]): string {
    this.count += 1;
    return pictureName(this.count, type);
  }

  nameOf = (id: string): string | undefined => this.names.get(id.toLowerCase());

  add(id: string, type: Parameters<typeof pictureName>[1]): string {
    const name = this.next(type);
    this.names.set(id.toLowerCase(), name);
    return name;
  }
}

async function* pageEntries(
  { db }: Source,
  { course: { organisationId }, items }: CourseContents,
  pictures: Pictures,
): AsyncGenerator<ZipEntry> {
  for (const [id, name] of pagesOf(items)) {
    const { doc } = found(await findPage(db, organisationId, id), 'a page');
    for (const picture of picturesIn(doc)) {
      if (!pictures.nameOf(picture)) {
        const row = found(await findLessonPicture(db, organisationId, picture), 'a picture');
        yield whole(pictures.add(picture, row.contentType), row.bytes);
      }
    }
    yield json(
      name,
      withPictures(doc, (picture) => pictures.nameOf(picture) ?? picture),
    );
  }
}

async function* videoEntries(
  source: Source,
  { course: { organisationId }, video }: CourseContents,
): AsyncGenerator<ZipEntry> {
  if (!video) {
    return;
  }
  const { id: videoId, storageKey, byteSize, contentType, captions } = video;
  yield stored(source, 'videos', storageKey, { name: videoName(contentType), size: byteSize });
  for (const { language } of captions) {
    const vtt = await captionsIn(source.db, { organisationId, videoId }, language);
    yield whole(captionsName(language), Buffer.from(found(vtt, 'the captions')));
  }
}

function* packageEntries(source: Source, uploads: readonly StoredFiles[]): Generator<ZipEntry> {
  const folders = foldersOf(uploads);
  for (const { storagePrefix, files } of uploads) {
    for (const { path, size } of files) {
      const name = `${folders.get(storagePrefix)}/${path}`;
      yield stored(source, 'packages', `${storagePrefix}${path}`, { name, size });
    }
  }
}

/** Every file that goes in, each read when its turn comes. What says what they are is the first. */
export async function* entriesOf(
  source: Source,
  contents: CourseContents,
): AsyncGenerator<ZipEntry> {
  const { id, organisationId, coverVersion } = contents.course;
  const pictures = new Pictures();
  if (coverVersion === null) {
    yield json(COURSE_JSON, describe(contents));
  } else {
    const cover = found(await findCoursePicture(source.db, organisationId, id), 'the picture');
    const name = pictures.next(cover.contentType);
    yield json(COURSE_JSON, describe(contents, name));
    yield whole(name, cover.bytes);
  }
  yield* pageEntries(source, contents, pictures);
  yield* videoEntries(source, contents);
  yield* packageEntries(source, contents.uploads);
}
