import { type CourseContents, type CourseLimits } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { describe } from './describe.js';
import { COURSE_JSON } from './format.js';
import {
  COURSE_FILE_LIMITS,
  MAX_COURSE_JSON,
  MAX_IDENTIFIER_BYTES,
  MAX_LISTED_BYTES,
  MAX_LISTED_FILES,
  MAX_MANIFEST_BYTES,
} from './limits.js';
import { Room } from './kept.js';
import { listedOver } from './listed.js';
import { MANIFEST_NAMES } from './manifests.js';
import { hasMoreFolders } from './folders.js';
import { foldersOf, namedFiles, namedVideos, pageName, pictureName } from './names.js';
import { type ZipEntry, zipBytes } from './zip-writer.js';

type Sized = Pick<ZipEntry, 'name' | 'size'>;

/** The longest name a page or picture can have in the file. */
const LONGEST = pictureName(99_999, 'image/webp');
const COVER = pictureName(1, 'image/webp');
const ANY_PAGE = pageName(1);

/** The text of all pages is counted with the first: only the sum of it is known. */
const writtenFiles = ({ written: { pages, pictures, bytes } }: CourseContents): Sized[] =>
  Array.from({ length: pages + pictures }, (_, at) => ({
    name: LONGEST,
    size: at === 0 ? bytes : 0,
  }));

/**
 * One entry for each file that goes in, `course.json` first. At least as large as what goes in: the
 * text of a page here is never shorter than in the file.
 */
function sizesOf(contents: CourseContents, toolKey?: Buffer): Sized[] {
  const { played, videos, lessonFiles, uploads } = contents;
  const folders = foldersOf(uploads);
  const course = JSON.stringify(
    describe(contents, { toolKey, cover: contents.course.coverVersion ? COVER : undefined }),
  );
  return [
    // Which lessons they are is read later, from the packages.
    { name: COURSE_JSON, size: Buffer.byteLength(course) + played.length * MAX_IDENTIFIER_BYTES },
    ...writtenFiles(contents),
    ...namedVideos(videos).flatMap(({ file, byteSize, captions }) => [
      { name: file, size: byteSize },
      ...captions.map(({ file: name, bytes }) => ({ name, size: bytes })),
    ]),
    ...namedFiles(lessonFiles).map(({ file: name, byteSize: size }) => ({ name, size })),
    ...uploads.flatMap(({ storagePrefix, files }) =>
      files.map(({ path, size }) => ({ name: `${folders.get(storagePrefix)}/${path}`, size })),
    ),
  ];
}

const listsOf = ({ played, uploads }: CourseContents) =>
  uploads.map(({ storagePrefix, files }) => ({
    paths: files.map(({ path }) => path),
    lessons: played.filter((one) => one.storagePrefix === storagePrefix).length,
  }));

const refused = (why: string): ApiError =>
  new ApiError('payload_too_large', `This course is too large for one file: ${why}`);
const mib = (bytes: number): string => `${bytes / 1024 ** 2} MiB`;
const inDigits = (count: number): string => count.toLocaleString('en-US');

const tooLarge = (): ApiError => {
  const { maxFiles, maxUploadBytes } = COURSE_FILE_LIMITS;
  const count = inDigits(maxFiles);
  return refused(`${mib(maxUploadBytes)}, ${count} files and ${count} folders at most`);
};

const EACH_LESSON = 'each counted once for every lesson that plays its package';
const LISTED = {
  files: `its packages list more than ${inDigits(MAX_LISTED_FILES)} files, ${EACH_LESSON}`,
  names: `the names of the files of its packages take more than ${mib(MAX_LISTED_BYTES)}, ${EACH_LESSON}`,
};

function checkLists(contents: CourseContents): void {
  const over = listedOver(listsOf(contents));
  if (over) {
    throw refused(LISTED[over]);
  }
}

const manifestsTooLarge = (): ApiError => {
  const most = `${MAX_MANIFEST_BYTES / 1024 ** 2} MiB`;
  const text = `The manifests of its packages are too large for one file: ${most} together at most`;
  return new ApiError('payload_too_large', text);
};

/** The same limit as on the way in, so that what is sent also comes back. */
function checkManifests({ uploads }: CourseContents): void {
  const manifests = uploads.map(
    ({ kind, files }) => files.find(({ path }) => path === MANIFEST_NAMES[kind])?.size ?? 0,
  );
  if (manifests.reduce((sum, size) => sum + size, 0) > MAX_MANIFEST_BYTES) {
    throw manifestsTooLarge();
  }
}

/** Refuses a course whose file would be larger than what an import takes, before any of it is sent. */
export function checkSize(contents: CourseContents, toolKey?: Buffer): void {
  checkManifests(contents);
  const sizes = sizesOf(contents, toolKey);
  const { maxFiles, maxUploadBytes, maxFileBytes } = COURSE_FILE_LIMITS;
  const [course] = sizes;
  if (course.size > MAX_COURSE_JSON) {
    throw refused(`its titles, texts and addresses take more than ${mib(MAX_COURSE_JSON)}`);
  }
  // Not the written files: the first of them stands for the text of every page.
  const stored = sizes.slice(1 + writtenFiles(contents).length);
  if (
    sizes.length > maxFiles ||
    zipBytes(sizes) > maxUploadBytes ||
    stored.some(({ size }) => size > maxFileBytes) ||
    hasMoreFolders([ANY_PAGE, ...sizes.map(({ name }) => name)], maxFiles)
  ) {
    throw tooLarge();
  }
  checkLists(contents);
}

/** Counts while the lessons are read, so that no more is read of a course that is too large. */
export function exportLimits(toolKey?: Buffer): CourseLimits {
  const room = new Room(manifestsTooLarge);
  const files = new Map<string, number>();
  return {
    take: (row) => {
      room.take([row]);
      files.set(row.storagePrefix, row.fileCount);
      if (
        [...files.values()].reduce((sum, count) => sum + count, 0) > COURSE_FILE_LIMITS.maxFiles
      ) {
        throw tooLarge();
      }
    },
    check: (contents) => checkSize(contents, toolKey),
  };
}
