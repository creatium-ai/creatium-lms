import { randomUUID } from 'node:crypto';
import { type LessonFileType } from '@open-lms/contracts';
import { type PackageFileRow, type ProbedVideo } from '@open-lms/db';
import { lessonFileTypeOf } from '../lesson-files/type-of.js';
import { unsupportedFile } from '../lesson-files/upload.js';
import { listedFiles } from '../routes/package-import.js';
import { contentOff } from '../scorm/off.js';
import { packagePrefix } from '../scorm/package/import.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { storeFiles } from '../scorm/package/store-files.js';
import { type ObjectStore } from '../storage/object-store.js';
import { storedFile } from '../storage/read-range.js';
import { probeVideo, Refused } from '../videos/probe/index.js';
import { type CheckedLessonFile } from './check-lesson-files.js';
import { type CheckedPackage } from './check-packages.js';
import { type CheckedFile } from './check-file.js';
import { type CheckedVideo } from './check-videos.js';
import { type Files } from './files.js';
import { type Stores } from './entries.js';
import { refusedFile, withPackage } from './refused.js';

/** Of one video or lesson file. */
export interface Place {
  id: string;
  storageKey: string;
}

/** Where the uploads of one new course go. */
export interface Places {
  /** By the folder each package has in the file. */
  packages: ReadonlyMap<string, string>;
  /** By the name each video has in the file. */
  videos: ReadonlyMap<string, Place>;
  /** By the name each PDF, Word file and slide deck has in the file. */
  lessonFiles: ReadonlyMap<string, Place>;
}

/** The uploads once they are stored. */
export interface Uploaded {
  /** The files of each package, by its folder in the file. */
  packages: ReadonlyMap<string, PackageFileRow[]>;
  /** What each video turned out to be, by its name in the file. */
  videos: ReadonlyMap<string, ProbedVideo>;
  lessonFiles: ReadonlyMap<string, LessonFileType>;
}

export function placesFor(
  organisationId: string,
  courseId: string,
  { packages, videos, lessonFiles }: CheckedFile,
): Places {
  const prefixes = packages.map(
    ({ folder, kind }) =>
      [folder, packagePrefix(kind, organisationId, courseId, randomUUID())] as const,
  );
  const oneEach = (
    kept: 'videos' | 'lesson-files',
    all: readonly { content: { file: string } }[],
  ) =>
    new Map(
      all.map(({ content: { file } }) => {
        const id = randomUUID();
        return [file, { id, storageKey: `${kept}/${organisationId}/${id}` }];
      }),
    );
  return {
    packages: new Map(prefixes),
    videos: oneEach('videos', videos),
    lessonFiles: oneEach('lesson-files', lessonFiles),
  };
}

export const prefixesOf = ({ packages, videos, lessonFiles }: Places): string[] => [
  ...packages.values(),
  ...[...videos.values(), ...lessonFiles.values()].map(({ storageKey }) => storageKey),
];

function storeFor(stores: Stores, kept: keyof Stores): ObjectStore {
  const store = stores[kept];
  if (!store) {
    throw contentOff('Uploaded');
  }
  return store;
}

/** Whether there is a place for everything it brings. */
export function requireStores(
  stores: Stores,
  { packages, videos, lessonFiles }: CheckedFile,
): void {
  if (packages.length > 0) {
    storeFor(stores, 'packages');
  }
  if (videos.length + lessonFiles.length > 0) {
    storeFor(stores, 'videos');
  }
}

async function storePackages(
  stores: Stores,
  packages: readonly CheckedPackage[],
  places: Places['packages'],
): Promise<Uploaded['packages']> {
  const stored = new Map<string, PackageFileRow[]>();
  for (const one of packages) {
    const store = storeFor(stores, 'packages');
    const place = places.get(one.folder) as string;
    const files = await withPackage(one, () => storeFiles(one.listing, store, place));
    stored.set(one.folder, listedFiles(files));
  }
  return stored;
}

/** Read from storage as an upload is, so what is looked at is what will be played. */
async function storeVideo(
  store: ObjectStore,
  files: Files,
  { size, content }: CheckedVideo,
  { storageKey }: Place,
): Promise<ProbedVideo> {
  const contentType = content.file.endsWith('.webm') ? 'video/webm' : 'video/mp4';
  const body = files.open(content.file);
  try {
    await store.put(storageKey, body, { length: size, contentType });
    return await probeVideo(storedFile(store, storageKey, size));
  } catch (err) {
    const isRefused = err instanceof Refused || err instanceof PackageRefused;
    throw isRefused ? refusedFile(err.message, content.file) : err;
  } finally {
    body.destroy();
  }
}

async function storeVideos(
  stores: Stores,
  { files, videos }: CheckedFile,
  places: Places['videos'],
): Promise<Uploaded['videos']> {
  const stored = new Map<string, ProbedVideo>();
  for (const video of videos) {
    const { file } = video.content;
    const place = places.get(file) as Place;
    stored.set(file, await storeVideo(storeFor(stores, 'videos'), files, video, place));
  }
  return stored;
}

/** The rule of an upload: read from storage, and told from the bytes alone. */
async function storeLessonFile(
  store: ObjectStore,
  files: Files,
  { size, content: { file } }: CheckedLessonFile,
  { storageKey }: Place,
): Promise<LessonFileType> {
  const body = files.open(file);
  try {
    await store.put(storageKey, body, { length: size, contentType: 'application/octet-stream' });
  } catch (err) {
    throw err instanceof PackageRefused ? refusedFile(err.message, file) : err;
  } finally {
    body.destroy();
  }
  const type = await lessonFileTypeOf(storedFile(store, storageKey, size));
  if (!type) {
    throw refusedFile(unsupportedFile().message, file);
  }
  return type;
}

async function storeLessonFiles(
  stores: Stores,
  { files, lessonFiles }: CheckedFile,
  places: Places['lessonFiles'],
): Promise<Uploaded['lessonFiles']> {
  const stored = new Map<string, LessonFileType>();
  for (const one of lessonFiles) {
    const { file } = one.content;
    const store = storeFor(stores, 'videos');
    stored.set(file, await storeLessonFile(store, files, one, places.get(file) as Place));
  }
  return stored;
}

/** Puts every upload in its place, one after the other. */
export async function storeUploads(
  stores: Stores,
  checked: CheckedFile,
  places: Places,
): Promise<Uploaded> {
  const packages = await storePackages(stores, checked.packages, places.packages);
  const videos = await storeVideos(stores, checked, places.videos);
  const lessonFiles = await storeLessonFiles(stores, checked, places.lessonFiles);
  return { packages, videos, lessonFiles };
}
