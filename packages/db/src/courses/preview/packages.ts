import { and, desc, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { findCmi5CourseToLaunch } from '../cmi5/course.js';
import { type PlayedCmi5Package } from '../cmi5/launch.js';
import { packagesOf } from '../played.js';
import { type ScormPackageRow } from '../scorm/packages.js';
import { type ScormFile } from '../scorm/session.js';
import { type Previewer } from './author.js';
import { previewItem } from './course.js';
import { type VideoToPreview } from './video.js';

const { cmi5PackageFiles, cmi5Packages, scormPackageFiles, scormPackages } = schema;

/** A lesson, and one package of it. */
export interface PackageToPreview extends VideoToPreview {
  packageId: string;
}

/** The newest package of a lesson, or the one that is named if it is one of them. */
type Wanted = VideoToPreview & { packageId?: string };

const PACKAGES = { scorm: scormPackages, cmi5: cmi5Packages };

/** Which packages are those of a lesson, or undefined when it plays none of this kind now. */
async function ofLesson(
  tx: Transaction,
  { packageId, ...asked }: Wanted,
  kind: keyof typeof PACKAGES,
) {
  const found = await previewItem(tx, asked);
  if (found.status !== 'found' || (found.item ?? found.course).kind !== kind) {
    return undefined;
  }
  const packages = PACKAGES[kind];
  const isOne = packagesOf(packages, found.course.id, found.item?.id ?? null);
  return and(isOne, packageId === undefined ? undefined : eq(packages.id, packageId));
}

export async function previewScormPackage(
  tx: Transaction,
  asked: Wanted,
): Promise<ScormPackageRow | undefined> {
  const isOne = await ofLesson(tx, asked, 'scorm');
  if (!isOne) {
    return undefined;
  }
  const newest = desc(scormPackages.version);
  const [found] = await tx.select().from(scormPackages).where(isOne).orderBy(newest).limit(1);
  return found;
}

export async function previewCmi5Package(
  tx: Transaction,
  asked: Wanted,
): Promise<PlayedCmi5Package | undefined> {
  const isOne = await ofLesson(tx, asked, 'cmi5');
  if (!isOne) {
    return undefined;
  }
  const { id, version } = cmi5Packages;
  const [found] = await tx
    .select({ id })
    .from(cmi5Packages)
    .where(isOne)
    .orderBy(desc(version))
    .limit(1);
  if (!found) {
    return undefined;
  }
  const { courseId } = asked;
  return { ...found, courseId, course: await findCmi5CourseToLaunch(tx, found.id) };
}

type FileToPreview = PackageToPreview & Previewer;

/** One file of the SCORM package that a preview plays, for whoever looks at it. */
export async function previewScormFile(
  tx: Transaction,
  { userId, ...asked }: FileToPreview,
  pathKey: string,
): Promise<ScormFile | undefined> {
  const isOne = await ofLesson(tx, asked, 'scorm');
  if (!isOne) {
    return undefined;
  }
  const { path, size, contentType, packageId } = scormPackageFiles;
  const isFile = and(eq(packageId, scormPackages.id), eq(scormPackageFiles.pathKey, pathKey));
  const storageKey = sql<string>`${scormPackages.storagePrefix} || ${path}`;
  const [file] = await tx
    .select({ storageKey, size, contentType })
    .from(scormPackages)
    .innerJoin(scormPackageFiles, isFile)
    .where(isOne);
  return file && { ...file, userId };
}

/** The same of a cmi5 package. */
export async function previewCmi5File(
  tx: Transaction,
  { userId, ...asked }: FileToPreview,
  pathKey: string,
): Promise<ScormFile | undefined> {
  const isOne = await ofLesson(tx, asked, 'cmi5');
  if (!isOne) {
    return undefined;
  }
  const { path, size, contentType, packageId } = cmi5PackageFiles;
  const isFile = and(eq(packageId, cmi5Packages.id), eq(cmi5PackageFiles.pathKey, pathKey));
  const storageKey = sql<string>`${cmi5Packages.storagePrefix} || ${path}`;
  const [file] = await tx
    .select({ storageKey, size, contentType })
    .from(cmi5Packages)
    .innerJoin(cmi5PackageFiles, isFile)
    .where(isOne);
  return file && { ...file, userId };
}
