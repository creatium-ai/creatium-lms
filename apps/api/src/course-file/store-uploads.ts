import { randomUUID } from 'node:crypto';
import { type PackageFileRow, type ProbedVideo } from '@open-lms/db';
import { listedFiles } from '../routes/package-import.js';
import { contentOff } from '../scorm/off.js';
import { packagePrefix } from '../scorm/package/import.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { storeFiles } from '../scorm/package/store-files.js';
import { type ObjectStore } from '../storage/object-store.js';
import { storedFile } from '../videos/complete.js';
import { probeVideo, Refused } from '../videos/probe/index.js';
import { type CheckedPackage } from './check-packages.js';
import { type CheckedFile } from './check-file.js';
import { type Stores } from './entries.js';
import { refusedFile, withPackage } from './refused.js';

/** Where the uploads of one new course go. */
export interface Places {
  /** By the folder each package has in the file. */
  packages: ReadonlyMap<string, string>;
  video?: { id: string; storageKey: string };
}

/** The uploads once they are stored. */
export interface Uploaded {
  /** The files of each package, by its folder in the file. */
  packages: ReadonlyMap<string, PackageFileRow[]>;
  video?: ProbedVideo;
}

export function placesFor(
  organisationId: string,
  courseId: string,
  { packages, video }: CheckedFile,
): Places {
  const prefixes = packages.map(
    ({ folder, kind }) =>
      [folder, packagePrefix(kind, organisationId, courseId, randomUUID())] as const,
  );
  const id = randomUUID();
  return {
    packages: new Map(prefixes),
    ...(video && { video: { id, storageKey: `videos/${organisationId}/${id}` } }),
  };
}

export const prefixesOf = ({ packages, video }: Places): string[] => [
  ...packages.values(),
  ...(video ? [video.storageKey] : []),
];

function storeFor(stores: Stores, kept: keyof Stores): ObjectStore {
  const store = stores[kept];
  if (!store) {
    throw contentOff('Uploaded');
  }
  return store;
}

/** Whether there is a place for everything it brings. */
export function requireStores(stores: Stores, { packages, video }: CheckedFile): void {
  if (packages.length > 0) {
    storeFor(stores, 'packages');
  }
  if (video) {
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
  { files, video }: Required<Pick<CheckedFile, 'files' | 'video'>>,
  { storageKey }: NonNullable<Places['video']>,
): Promise<ProbedVideo> {
  const { size, content } = video;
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

/** Puts every upload in its place, one after the other. */
export async function storeUploads(
  stores: Stores,
  checked: CheckedFile,
  places: Places,
): Promise<Uploaded> {
  const packages = await storePackages(stores, checked.packages, places.packages);
  const { video } = checked;
  if (!video || !places.video) {
    return { packages };
  }
  const store = storeFor(stores, 'videos');
  return { packages, video: await storeVideo(store, { ...checked, video }, places.video) };
}
