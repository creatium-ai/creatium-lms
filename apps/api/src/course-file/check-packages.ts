import { type NewPackageRow } from '@open-lms/db';
import { CMI5_MANIFEST, type Cmi5Contents } from '../cmi5/course-structure.js';
import { checkPackage, type FoundPackage } from '../scorm/package/import.js';
import { DEFAULT_LIMITS } from '../scorm/package/limits.js';
import { lessonsIn, type PackageLaunch, SCORM_MANIFEST } from '../scorm/package/manifest.js';
import { type ZipListing } from '../scorm/package/zip.js';
import { type Files } from './files.js';
import { type CourseFile, lessonsOf } from './format.js';
import { MAX_LISTED_FILES } from './limits.js';
import { refusedFile, withPackage } from './refused.js';

type Playing = Extract<ReturnType<typeof lessonsOf>[number]['content'], { package: string }>;
type Found =
  | ({ kind: 'scorm' } & FoundPackage<PackageLaunch>)
  | ({ kind: 'cmi5' } & FoundPackage<Cmi5Contents>);

/** One package of the file, checked as an upload of it alone would be. */
export type CheckedPackage = Found & {
  folder: string;
  listing: ZipListing;
  /** Of the first lesson that plays it. */
  title: string;
};

/** What a row of a package says about what it plays. */
export type Played<K extends NewPackageRow = NewPackageRow> = K extends NewPackageRow
  ? Omit<K, 'id' | 'itemId' | 'totalBytes' | 'storagePrefix' | 'files'>
  : never;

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

async function checkOne(
  files: Files,
  { title, content: { package: folder, kind } }: Lesson & { content: Playing },
): Promise<CheckedPackage> {
  const listing = within(files, folder);
  const one = { title, folder, listing };
  checkLimits(listing, folder);
  return withPackage(one, async () =>
    kind === 'scorm'
      ? { ...one, kind, ...(await checkPackage(SCORM_MANIFEST, listing, DEFAULT_LIMITS)) }
      : { ...one, kind, ...(await checkPackage(CMI5_MANIFEST, listing, DEFAULT_LIMITS)) },
  );
}

type PlayingScorm = Extract<Playing, { kind: 'scorm' }>;

/** The lesson of a SCORM package it names. Of several with its address, the one that has its turn. */
function lessonAt(from: PackageLaunch, { launch, identifier }: PlayingScorm, turn: number) {
  const same = lessonsIn(from).filter(({ launchHref }) => launchHref === launch);
  return identifier === undefined
    ? same[Math.min(turn, same.length - 1)]
    : same.find(({ itemIdentifier }) => itemIdentifier === identifier);
}

/** Picks the lessons of packages by their addresses, as `course.json` names them. */
export function lessonPicker(packages: readonly CheckedPackage[]) {
  const byFolder = new Map(packages.map((one) => [one.folder, one]));
  const turns = new Map<string, number>();
  return (content: Playing): { from: CheckedPackage; played: Played } => {
    const from = byFolder.get(content.package) as CheckedPackage;
    const { warnings } = from.launch;
    if (from.kind === 'cmi5' || content.kind === 'cmi5') {
      const { title, course: structure } = from.launch as Cmi5Contents;
      return { from, played: { kind: 'cmi5', title, structure, warnings } };
    }
    // Two lessons of a package can have one address: they come in the order of the package.
    const key = `${content.package} ${content.launch}`;
    const turn = turns.get(key) ?? 0;
    turns.set(key, turn + 1);
    const lesson = lessonAt(from.launch, content, turn);
    if (!lesson) {
      throw refusedFile('A lesson is not in its package', content.package);
    }
    const { title, launchHref, settings } = lesson;
    const { scormVersion } = settings;
    const played = { title, launchHref, scormVersion, settings: { ...settings }, warnings };
    return { from, played: { kind: 'scorm', ...played } };
  };
}

/** Checks every package that a lesson plays. Several lessons can play from one. */
export async function checkPackages(files: Files, course: CourseFile): Promise<CheckedPackage[]> {
  const lessons = lessonsOf(course).filter(isPlaying);
  const playing = lessons.map(({ content }) => content);
  const firsts = new Map<string, (typeof lessons)[number]>();
  for (const lesson of lessons) {
    const { package: folder, kind } = lesson.content;
    const first = firsts.get(folder) ?? lesson;
    if (first.content.kind !== kind) {
      throw refusedFile('A package is named as SCORM and as cmi5', 'course.json');
    }
    firsts.set(folder, first);
  }
  const checked: CheckedPackage[] = [];
  for (const first of firsts.values()) {
    checked.push(await checkOne(files, first));
  }
  const sizes = new Map(checked.map((one) => [one.folder, one.fileCount]));
  const listed = playing.reduce((sum, one) => sum + (sizes.get(one.package) ?? 0), 0);
  if (listed > MAX_LISTED_FILES) {
    throw refusedFile('The packages have too many lessons and files for one course', 'packages');
  }
  // Whether each lesson is in its package, while nothing is stored yet.
  playing.forEach(lessonPicker(checked));
  return checked;
}
