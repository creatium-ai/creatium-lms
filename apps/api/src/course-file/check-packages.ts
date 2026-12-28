import { type NewPackageRow } from '@open-lms/db';
import { CMI5_MANIFEST } from '../cmi5/course-structure.js';
import { checkPackage } from '../scorm/package/import.js';
import { DEFAULT_LIMITS } from '../scorm/package/limits.js';
import {
  type Lesson as ScormLesson,
  lessonsIn,
  SCORM_MANIFEST,
} from '../scorm/package/manifest.js';
import { refuseSeveral } from '../routes/scorm-packages.js';
import { type ZipListing } from '../scorm/package/zip.js';
import { type Files } from './files.js';
import { type CourseFile, lessonsOf } from './format.js';
import { Room } from './kept.js';
import { MAX_MANIFEST_BYTES } from './limits.js';
import { listedOver } from './listed.js';
import { MANIFEST_NAMES } from './manifests.js';
import { refusedFile, withPackage } from './refused.js';

type Playing = Extract<ReturnType<typeof lessonsOf>[number]['content'], { package: string }>;
type PlayingScorm = Extract<Playing, { kind: 'scorm' }>;

/** What a row of a package says about what it plays. */
export type Played<K extends NewPackageRow = NewPackageRow> = K extends NewPackageRow
  ? Omit<K, 'id' | 'itemId' | 'totalBytes' | 'storagePrefix' | 'files'>
  : never;

/** One package of the file, checked as an upload of it alone would be. */
export interface CheckedPackage {
  kind: Playing['kind'];
  folder: string;
  listing: ZipListing;
  /** Of the first lesson that plays it. */
  title: string;
  fileCount: number;
  /** Bytes of all its files. */
  totalBytes: number;
  /** For each lesson that plays it, in their order. Nothing else of its manifest is kept. */
  played: Played[];
}

type Lesson = ReturnType<typeof lessonsOf>[number];
const isPlaying = (lesson: Lesson): lesson is Lesson & { content: Playing } =>
  lesson.content.kind === 'scorm' || lesson.content.kind === 'cmi5';

/** The files below one folder, by the names they have in their package. */
function within({ listing }: Files, folder: string): ZipListing {
  const start = `${folder}/`;
  const files = listing.files
    .filter(({ name }) => name.startsWith(start))
    .map((file) => ({ ...file, name: file.name.slice(start.length) }));
  return { files, open: listing.open };
}

function checkLimits({ files }: ZipListing, folder: string): void {
  const { maxFiles, maxNameBytes, maxNameSegments } = DEFAULT_LIMITS;
  const isLong = ({ name }: { name: string }) =>
    Buffer.byteLength(name) > maxNameBytes || name.split('/').length > maxNameSegments;
  if (files.length > maxFiles || files.some(isLong)) {
    throw refusedFile('This package has more files, or longer names, than allowed', folder);
  }
}

/** The lesson of a SCORM package it names. Of several with its address, the one that has its turn. */
function lessonAt(all: readonly ScormLesson[], { launch, identifier }: PlayingScorm, turn: number) {
  const same = all.filter(({ launchHref }) => launchHref === launch);
  return identifier === undefined
    ? same[Math.min(turn, same.length - 1)]
    : same.find(({ itemIdentifier }) => itemIdentifier === identifier);
}

/** The lesson of its package that each plays. */
function lessonsPlayed(
  all: readonly ScormLesson[],
  playing: readonly PlayingScorm[],
): ScormLesson[] {
  return playing.map((content, at) => {
    // Two lessons of a package can have one address: they come in the order of the package.
    const turn = playing.slice(0, at).filter((one) => one.launch === content.launch).length;
    const lesson = lessonAt(all, content, turn);
    if (!lesson) {
      throw refusedFile('A lesson is not in its package', content.package);
    }
    return lesson;
  });
}

function scormRow(
  { title, launchHref, settings, lessonOrder }: ScormLesson,
  notes: string[],
  follow: boolean,
) {
  const warnings = follow ? notes : notes.filter((note) => !note.startsWith('prerequisite:'));
  if (!follow && warnings.length !== notes.length) {
    warnings.push('prerequisites-not-enforced');
  }
  const { scormVersion } = settings;
  const row = {
    ...(follow && lessonOrder && { lessonOrder }),
    title,
    launchHref,
    scormVersion,
    settings: { ...settings },
    warnings,
  };
  return { kind: 'scorm', ...row } as const;
}

const tooLargeTogether = () =>
  refusedFile('The manifests of its packages are too large together', 'packages');

type Playable = Pick<Package, 'playing' | 'isWhole'>;
/** `played` is a copy: a part of a text would keep the whole manifest in memory. */
type ReadPackage = (
  listing: ZipListing,
  all: Playable,
  room: Room,
) => Promise<Pick<CheckedPackage, 'fileCount' | 'totalBytes' | 'played'>>;

const readScorm: ReadPackage = async (listing, { playing, isWhole }, room) => {
  const { launch, ...sizes } = await checkPackage(SCORM_MANIFEST, listing, DEFAULT_LIMITS);
  const all = lessonsIn(launch);
  if (isWhole && all.length > 1) {
    refuseSeveral(all.length);
  }
  const lessons = lessonsPlayed(all, playing as PlayingScorm[]);
  // Lessons that play the same share a row, here and in the copy.
  const follow = playing.some((content) => 'prerequisites' in content && content.prerequisites);
  if (follow && new Set(lessons).size !== lessons.length) {
    throw refusedFile('A lesson with rules is listed twice', playing[0].package);
  }
  const rows = new Map(
    lessons.map((lesson) => [lesson, scormRow(lesson, launch.warnings, follow)]),
  );
  const played = lessons.map((lesson) => rows.get(lesson) as ReturnType<typeof scormRow>);
  room.take(played);
  return { ...sizes, played: structuredClone(played) };
};

const readCmi5: ReadPackage = async (listing, { playing }, room) => {
  const { launch, ...sizes } = await checkPackage(CMI5_MANIFEST, listing, DEFAULT_LIMITS);
  const { title, course, warnings } = launch;
  const row = { title, structure: course, warnings };
  room.take(playing.map(() => row));
  const one = { ...row, kind: 'cmi5', structure: JSON.stringify(course) } as const;
  return { ...sizes, played: structuredClone(playing.map(() => one)) };
};

interface Package {
  title: string;
  folder: string;
  playing: Playing[];
  /** Whether the course is what it plays, without modules. */
  isWhole: boolean;
}

async function checkOne(files: Files, all: Package, room: Room) {
  const { title, folder, playing } = all;
  const listing = within(files, folder);
  const one = { title, folder, listing };
  checkLimits(listing, folder);
  const [{ kind }] = playing;
  const read = kind === 'scorm' ? readScorm : readCmi5;
  return { ...one, kind, ...(await withPackage(one, () => read(listing, all, room))) };
}

/** The packages that lessons play. Several lessons can play from one. */
function packagesOf(course: CourseFile): Package[] {
  const all = new Map<string, Package>();
  for (const { title, content } of lessonsOf(course).filter(isPlaying)) {
    const { package: folder, kind } = content;
    const one = all.get(folder) ?? { title, folder, playing: [], isWhole: course.modules === null };
    if (one.playing.some((other) => other.kind !== kind)) {
      throw refusedFile('A package is named as SCORM and as cmi5', 'course.json');
    }
    one.playing.push(content);
    all.set(folder, one);
  }
  return [...all.values()];
}

/** Before any of them is read. The sizes are kept to, as reading stops where one is passed. */
function checkManifests(files: Files, packages: readonly Package[]): void {
  const names = packages.map(
    ({ folder, playing }) => `${folder}/${MANIFEST_NAMES[playing[0].kind]}`,
  );
  const sizes = names.map((name) => (files.has(name) ? files.sizeOf(name) : 0));
  if (sizes.reduce((sum, size) => sum + size, 0) > MAX_MANIFEST_BYTES) {
    throw tooLargeTogether();
  }
}

/** Checks every package that a lesson plays. */
export async function checkPackages(files: Files, course: CourseFile): Promise<CheckedPackage[]> {
  const packages = packagesOf(course);
  checkManifests(files, packages);
  const room = new Room(tooLargeTogether);
  const checked: CheckedPackage[] = [];
  for (const one of packages) {
    checked.push(await checkOne(files, one, room));
  }
  const lists = checked.map(({ listing, played }) => ({
    paths: listing.files.map(({ name }) => name),
    lessons: played.length,
  }));
  if (listedOver(lists)) {
    throw refusedFile('The packages have too many lessons and files for one course', 'packages');
  }
  return checked;
}
