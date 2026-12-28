import { randomUUID } from 'node:crypto';
import {
  MAX_PAGE_LENGTH,
  PageDocInput,
  pagePictures,
  PICTURE_MAX_BYTES,
} from '@open-lms/contracts';
import { MAX_STORED_CAPTIONS, type NewCoursePicture, type WrittenPage } from '@open-lms/db';
import { looksLike } from '../routes/picture.js';
import { NotCaptions, toVtt } from '../videos/captions/to-vtt.js';
import { refusedShape } from './check-course.js';
import { type Files } from './files.js';
import { type ContentInFile, type CourseFile, lessonsOf, PictureFile } from './format.js';
import { pictureTypeOf } from './names.js';
import { withPictures } from './pages.js';
import { refusedFile } from './refused.js';

/** The bound of a page is in characters, and one can take four bytes. */
const MAX_PAGE_BYTES = 4 * MAX_PAGE_LENGTH;

async function readPicture(files: Files, name: string): Promise<NewCoursePicture> {
  const bytes = await files.read(name, PICTURE_MAX_BYTES);
  const contentType = pictureTypeOf(name);
  if (!looksLike(contentType, bytes)) {
    throw refusedFile('This file is not a picture of that type', name);
  }
  return { contentType, bytes };
}

async function readPage(
  files: Files,
  name: string,
  idOf: (picture: string) => string,
): Promise<WrittenPage> {
  const value = (await files.json(name, MAX_PAGE_BYTES)) as { content?: unknown } | null;
  const content = value?.content;
  const page = PageDocInput.safeParse(
    Array.isArray(content) ? withPictures({ ...value, content }, idOf) : value,
  );
  if (!page.success) {
    throw refusedShape(name, page.error);
  }
  return { doc: page.data, pictureIds: pagePictures(page.data) };
}

/** The pictures of all pages, each with an id of its own from here on. */
class PageImages {
  readonly ids = new Map<string, string>();

  idOf = (name: string): string => {
    if (!PictureFile.safeParse(name).success) {
      throw refusedFile('A page names a picture that is not in the course file', name);
    }
    const id = this.ids.get(name) ?? randomUUID();
    this.ids.set(name, id);
    return id;
  };
}

export interface Written {
  /** Each page by its name in the file. It is read again when it is stored. */
  readPage: (name: string) => Promise<WrittenPage>;
  pictures: { id: string; read: () => Promise<NewCoursePicture> }[];
  cover?: { id: string; read: () => Promise<NewCoursePicture> };
  /** The names of everything read here. */
  names: string[];
  /** What the pictures take in storage. The words of pages are not counted, as anywhere. */
  bytes: number;
}

const pageNames = (course: CourseFile): string[] =>
  lessonsOf(course).flatMap(({ content }) =>
    'page' in content && content.page ? [content.page] : [],
  );

/** Reads every page and picture once, one at a time, and refuses what a page here cannot hold. */
export async function checkWritten(files: Files, course: CourseFile): Promise<Written> {
  const images = new PageImages();
  const pages = [...new Set(pageNames(course))];
  const page = (name: string) => readPage(files, name, images.idOf);
  for (const name of pages) {
    await page(name);
  }
  const cover = course.cover && 'picture' in course.cover ? course.cover.picture : undefined;
  const pictures = [...images.ids.keys()];
  let bytes = 0;
  for (const name of cover ? [cover, ...pictures] : pictures) {
    bytes += (await readPicture(files, name)).bytes.length;
  }
  return {
    readPage: page,
    pictures: [...images.ids].map(([name, id]) => ({ id, read: () => readPicture(files, name) })),
    ...(cover && { cover: { id: randomUUID(), read: () => readPicture(files, cover) } }),
    names: [...pages, ...pictures, ...(cover ? [cover] : [])],
    bytes,
  };
}

type Uploaded = Extract<ContentInFile, { kind: 'video-file' }>;

export interface Captions {
  language: string;
  /** What they take in storage. */
  bytes: number;
  /** Reads them again: those of all videos together can be too much to keep in memory. */
  read: () => Promise<string>;
}

function writtenAnew(bytes: Buffer, file: string): string {
  try {
    return toVtt(bytes);
  } catch (err) {
    throw err instanceof NotCaptions ? refusedFile('These are not captions', file) : err;
  }
}

/** Captions, written anew as those of any other upload are. */
async function readCaptions(files: Files, file: string): Promise<string> {
  // More than an upload may have: the LMS keeps captions a little larger than they were sent.
  const vtt = writtenAnew(await files.read(file, MAX_STORED_CAPTIONS), file);
  if (Buffer.byteLength(vtt) > MAX_STORED_CAPTIONS) {
    throw refusedFile('These captions are too large', file);
  }
  return vtt;
}

/** Reads the captions of an uploaded video once, one at a time, and refuses what are none. */
export async function checkCaptions(files: Files, { captions }: Uploaded): Promise<Captions[]> {
  const checked: Captions[] = [];
  for (const { language, file } of captions) {
    const read = () => readCaptions(files, file);
    checked.push({ language, read, bytes: Buffer.byteLength(await read()) });
  }
  return checked;
}
