import { type CourseContents } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { describe } from './describe.js';
import { COURSE_JSON } from './format.js';
import {
  COURSE_FILE_LIMITS,
  MAX_COURSE_JSON,
  MAX_IDENTIFIER_BYTES,
  MAX_LISTED_FILES,
  MAX_MANIFEST_BYTES,
} from './limits.js';
import { MANIFEST_NAMES, manifestBytes, settingsBytes } from './manifests.js';
import { hasMoreFolders } from './folders.js';
import { captionsName, foldersOf, pageName, pictureName, videoName } from './names.js';
import { type ZipEntry, zipBytes } from './zip-writer.js';

type Sized = Pick<ZipEntry, 'name' | 'size'>;

/** The longest name a page or picture can have in the file. */
const LONGEST = pictureName(99_999, 'image/webp');
const COVER = pictureName(1, 'image/webp');
const ANY_PAGE = pageName(1);

/** At least as large as what goes in: the text of a page here is never shorter than in the file. */
function sizesOf(contents: CourseContents): Sized[] {
  const { played, video, uploads, written } = contents;
  const folders = foldersOf(uploads);
  const course = JSON.stringify(
    describe(contents, { cover: contents.course.coverVersion ? COVER : undefined }),
  );
  return [
    // Which lessons they are is read later, from the packages.
    { name: COURSE_JSON, size: Buffer.byteLength(course) + played.length * MAX_IDENTIFIER_BYTES },
    { name: LONGEST, size: written.bytes },
    ...Array.from({ length: written.pages + written.pictures }, () => ({ name: LONGEST, size: 0 })),
    ...(video ? [{ name: videoName(video.contentType), size: video.byteSize }] : []),
    ...(video?.captions ?? []).map(({ language, bytes }) => ({
      name: captionsName(language),
      size: bytes,
    })),
    ...uploads.flatMap(({ storagePrefix, files }) =>
      files.map(({ path, size }) => ({ name: `${folders.get(storagePrefix)}/${path}`, size })),
    ),
  ];
}

const listedFiles = ({ played, uploads }: CourseContents): number => {
  const counts = new Map(uploads.map(({ storagePrefix, files }) => [storagePrefix, files.length]));
  return played.reduce((sum, { storagePrefix }) => sum + (counts.get(storagePrefix) ?? 0), 0);
};

const tooLarge = (): ApiError => {
  const { maxFiles, maxUploadBytes } = COURSE_FILE_LIMITS;
  const count = maxFiles.toLocaleString('en-US');
  const most = `${maxUploadBytes / 1024 ** 2} MiB, ${count} files and ${count} folders`;
  return new ApiError(
    'payload_too_large',
    `This course is too large for one file: ${most} at most`,
  );
};

/** The same limit as on the way in, so that what is sent also comes back. */
function checkManifests({ played, uploads }: CourseContents): void {
  const manifests = uploads.map(({ kind, storagePrefix, files }) => ({
    kind,
    lessons: played.filter((one) => one.storagePrefix === storagePrefix).length,
    bytes: files.find(({ path }) => path === MANIFEST_NAMES[kind])?.size ?? 0,
  }));
  const kept = played.reduce(
    (sum, { settings }) => sum + (settings ? settingsBytes(settings) : 0),
    0,
  );
  if (Math.max(manifestBytes(manifests), kept) > MAX_MANIFEST_BYTES) {
    const most = `${MAX_MANIFEST_BYTES / 1024 ** 2} MiB`;
    const text = `The manifests of its packages are too large for one file: ${most} together at most`;
    throw new ApiError('payload_too_large', text);
  }
}

/** Refuses a course whose file would be larger than what an import takes, before any of it is sent. */
export function checkSize(contents: CourseContents): void {
  checkManifests(contents);
  const sizes = sizesOf(contents);
  const { maxFiles, maxUploadBytes, maxFileBytes } = COURSE_FILE_LIMITS;
  const [course, , ...files] = sizes;
  if (
    course.size > MAX_COURSE_JSON ||
    sizes.length > maxFiles ||
    zipBytes(sizes) > maxUploadBytes ||
    files.some(({ size }) => size > maxFileBytes) ||
    listedFiles(contents) > MAX_LISTED_FILES ||
    hasMoreFolders([ANY_PAGE, ...sizes.map(({ name }) => name)], maxFiles)
  ) {
    throw tooLarge();
  }
}
