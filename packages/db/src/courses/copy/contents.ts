import { and, asc, desc, eq, getTableColumns, isNull } from 'drizzle-orm';
import { courseSkillIds, courseSkillNames } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import { cmi5Packages, courseItems, courseModules, scormPackages } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { packagesOf } from '../played.js';

// What belongs to a course, whether it is copied or put in a file.

export const PACKAGES = { scorm: scormPackages, cmi5: cmi5Packages } as const;
export type PackageKind = keyof typeof PACKAGES;

export const isPackageKind = (kind: string | null): kind is PackageKind =>
  kind !== null && Object.hasOwn(PACKAGES, kind);

/** The modules of a course, in order. */
export const modulesIn = (tx: Transaction, courseId: string) =>
  tx
    .select()
    .from(courseModules)
    .where(eq(courseModules.courseId, courseId))
    .orderBy(asc(courseModules.position));

/** What is in its modules now, without what was taken out. */
export const itemsIn = (tx: Transaction, courseId: string, target: 'copy' | 'file') =>
  tx
    .select({
      ...getTableColumns(courseItems),
      checked: target === 'file' ? courseSkillNames : courseSkillIds,
    })
    .from(courseItems)
    .where(and(eq(courseItems.courseId, courseId), isNull(courseItems.removedAt)))
    .orderBy(asc(courseItems.position));

/** The package that a course, or an item of it, plays now. Older versions are for open attempts. */
export async function packageNow(
  tx: Database | Transaction,
  kind: PackageKind,
  courseId: string,
  itemId: string | null,
) {
  const packages = PACKAGES[kind] as typeof scormPackages;
  const [latest] = await tx
    .select()
    .from(packages)
    .where(packagesOf(packages, courseId, itemId))
    .orderBy(desc(packages.version))
    .limit(1);
  return latest as typeof latest | undefined;
}
