import { and, desc, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { packagesOf } from '../played.js';
import { type ScormPackageRow } from '../scorm/packages.js';
import { type ScormFile } from '../scorm/session.js';
import { type Previewer } from './author.js';
import { previewItem } from './course.js';
import { type VideoToPreview } from './video.js';

const { scormPackageFiles, scormPackages } = schema;

/** A lesson, and one package of it. */
export interface PackageToPreview extends VideoToPreview {
  packageId: string;
}

/** Which packages are those of a lesson, or undefined when it plays none of this kind now. */
async function ofLesson(tx: Transaction, asked: VideoToPreview, kind: 'scorm') {
  const found = await previewItem(tx, asked);
  if (found.status !== 'found' || (found.item ?? found.course).kind !== kind) {
    return undefined;
  }
  return packagesOf(scormPackages, found.course.id, found.item?.id ?? null);
}

/** The package that a lesson plays: the newest, or the one that is named if it is one of them. */
export async function previewScormPackage(
  tx: Transaction,
  { packageId, ...asked }: VideoToPreview & { packageId?: string },
): Promise<ScormPackageRow | undefined> {
  const isOne = await ofLesson(tx, asked, 'scorm');
  if (!isOne) {
    return undefined;
  }
  const [found] = await tx
    .select()
    .from(scormPackages)
    .where(and(isOne, packageId === undefined ? undefined : eq(scormPackages.id, packageId)))
    .orderBy(desc(scormPackages.version))
    .limit(1);
  return found;
}

/** One file of the package that a preview plays, for whoever looks at it. */
export async function previewScormFile(
  tx: Transaction,
  { userId, packageId, ...asked }: PackageToPreview & Previewer,
  pathKey: string,
): Promise<ScormFile | undefined> {
  const isOne = await ofLesson(tx, asked, 'scorm');
  if (!isOne) {
    return undefined;
  }
  const isFile = and(
    eq(scormPackageFiles.packageId, scormPackages.id),
    eq(scormPackageFiles.pathKey, pathKey),
  );
  const [file] = await tx
    .select({
      storageKey: sql<string>`${scormPackages.storagePrefix} || ${scormPackageFiles.path}`,
      size: scormPackageFiles.size,
      contentType: scormPackageFiles.contentType,
    })
    .from(scormPackages)
    .innerJoin(scormPackageFiles, isFile)
    .where(and(isOne, eq(scormPackages.id, packageId)));
  return file && { ...file, userId };
}
