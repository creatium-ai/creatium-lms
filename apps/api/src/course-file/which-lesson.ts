import { Readable } from 'node:stream';
import { isDeepStrictEqual } from 'node:util';
import { type CourseContents, type PlayedPackage, type StoredFiles } from '@open-lms/db';
import { readManifest } from '../scorm/package/import.js';
import { DEFAULT_LIMITS } from '../scorm/package/limits.js';
import { type Lesson, lessonsIn, SCORM_MANIFEST } from '../scorm/package/manifest.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { shortTitle } from '../scorm/package/title.js';
import { type Source } from './entries.js';
import { MAX_IDENTIFIER } from './limits.js';
import { storedBytes } from './stored-bytes.js';

/** By the item that plays it: null for a course without modules. */
export type Identifiers = ReadonlyMap<string | null, string>;

async function lessonsOf({ stores, gone }: Source, upload: StoredFiles): Promise<Lesson[]> {
  const files = upload.files.map(({ path: name, size }) => ({ name, size }));
  const open = ({ name }: { name: string }) =>
    Readable.from(storedBytes(stores.packages, gone, `${upload.storagePrefix}${name}`));
  try {
    return lessonsIn(await readManifest(SCORM_MANIFEST, { files, open }, DEFAULT_LIMITS));
  } catch (err) {
    if (err instanceof PackageRefused) {
      return [];
    }
    throw err;
  }
}

/** A row does not say which lesson of its package it is, but it has all the manifest said of it. */
const isOf =
  ({ title, launchHref, settings }: PlayedPackage) =>
  (lesson: Lesson): boolean =>
    // One stored before titles had a limit is in the row as long as it was.
    lesson.title === shortTitle(title) &&
    lesson.launchHref === launchHref &&
    lesson.itemIdentifier.length <= MAX_IDENTIFIER &&
    isDeepStrictEqual(JSON.parse(JSON.stringify(lesson.settings)), settings);

/** Which lesson of its SCORM package each item plays, as the manifest names it. */
export async function identifiersOf(
  source: Source,
  { uploads, played }: CourseContents,
): Promise<Identifiers> {
  const found = new Map<string | null, string>();
  for (const upload of uploads.filter(({ kind }) => kind === 'scorm')) {
    const lessons = await lessonsOf(source, upload);
    for (const one of played.filter((each) => each.storagePrefix === upload.storagePrefix)) {
      const lesson = lessons.find(isOf(one));
      if (lesson) {
        found.set(one.itemId, lesson.itemIdentifier);
      }
    }
  }
  return found;
}
