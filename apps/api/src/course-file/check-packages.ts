import { type NewPackageRow } from '@open-lms/db';
import { CMI5_MANIFEST, type Cmi5Contents } from '../cmi5/course-structure.js';
import { checkPackage } from '../scorm/package/import.js';
import { DEFAULT_LIMITS } from '../scorm/package/limits.js';
import {
  type Lesson as ScormLesson,
  lessonsIn,
  type PackageLaunch,
  SCORM_MANIFEST,
} from '../scorm/package/manifest.js';
import { refuseSeveral } from '../routes/scorm-packages.js';
import { type ZipListing } from '../scorm/package/zip.js';
import { type Files } from './files.js';
import { type CourseFile, lessonsOf } from './format.js';
import { MAX_LISTED_FILES, MAX_MANIFEST_BYTES } from './limits.js';
import { MANIFEST_NAMES, manifestBytes, settingsBytes } from './manifests.js';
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

function scormPlayed(launch: PackageLaunch, playing: readonly PlayingScorm[], isWhole: boolean) {
  const { warnings } = launch;
  const all = lessonsIn(launch);
  if (isWhole && all.length > 1) {
    refuseSeveral(all.length);
  }
  return playing.map((content, at) => {
    // Two lessons of a package can have one address: they come in the order of the package.
    const turn = playing.slice(0, at).filter((one) => one.launch === content.launch).length;
    const lesson = lessonAt(all, content, turn);
    if (!lesson) {
      throw refusedFile('A lesson is not in its package', content.package);
    }
    const { title, launchHref, settings } = lesson;
    const { scormVersion } = settings;
    const played = { title, launchHref, scormVersion, settings: { ...settings }, warnings };
    return { kind: 'scorm', ...played } as const;
  });
}

function cmi5Played({ title, course, warnings }: Cmi5Contents, count: number): Played[] {
  const one: Played = { kind: 'cmi5', title, structure: JSON.stringify(course), warnings };
  return Array.from({ length: count }, () => one);
}

const tooLargeTogether = () =>
  refusedFile('The manifests of its packages are too large together', 'packages');

/** Several lessons can play the same one of a package, and each keeps its settings. */
class Room {
  private bytes = 0;

  take(played: readonly { settings: object }[]): void {
    this.bytes += played.reduce((sum, { settings }) => sum + settingsBytes(settings), 0);
    if (this.bytes > MAX_MANIFEST_BYTES) {
      throw tooLargeTogether();
    }
  }
}

/** What a manifest says of the lessons that play, in copies: a part of a text would keep it all. */
async function readPackage(listing: ZipListing, { playing, isWhole }: Package, room: Room) {
  const scorm = playing.filter((one) => one.kind === 'scorm');
  if (scorm.length > 0) {
    const { launch, ...sizes } = await checkPackage(SCORM_MANIFEST, listing, DEFAULT_LIMITS);
    const played = scormPlayed(launch, scorm, isWhole);
    room.take(played);
    return { ...sizes, played: structuredClone(played) };
  }
  const { launch, ...sizes } = await checkPackage(CMI5_MANIFEST, listing, DEFAULT_LIMITS);
  return { ...sizes, played: structuredClone(cmi5Played(launch, playing.length)) };
}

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
  const read = await withPackage(one, () => readPackage(listing, all, room));
  return { ...one, kind: playing[0].kind, ...read };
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

/** Before any of them is read: what they say of themselves is held in memory. */
function checkManifests(files: Files, packages: readonly Package[]): void {
  const sizes = packages.map(({ folder, playing }) => {
    const { kind } = playing[0];
    const name = `${folder}/${MANIFEST_NAMES[kind]}`;
    return { kind, lessons: playing.length, bytes: files.has(name) ? files.sizeOf(name) : 0 };
  });
  if (manifestBytes(sizes) > MAX_MANIFEST_BYTES) {
    throw tooLargeTogether();
  }
}

/** Checks every package that a lesson plays. */
export async function checkPackages(files: Files, course: CourseFile): Promise<CheckedPackage[]> {
  const packages = packagesOf(course);
  checkManifests(files, packages);
  const room = new Room();
  const checked: CheckedPackage[] = [];
  for (const one of packages) {
    checked.push(await checkOne(files, one, room));
  }
  const listed = checked.reduce((sum, { fileCount, played }) => sum + fileCount * played.length, 0);
  if (listed > MAX_LISTED_FILES) {
    throw refusedFile('The packages have too many lessons and files for one course', 'packages');
  }
  return checked;
}
