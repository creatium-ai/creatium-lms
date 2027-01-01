import { and, desc, eq, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import type * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { isPackageKind, type PackageKind, packageNow, PACKAGES } from '../copy/contents.js';

type ScormPackages = typeof schema.scormPackages;

export type ShownPackage = Pick<ScormPackages['$inferSelect'], 'id' | 'title' | 'createdAt'> & {
  prerequisiteNote?: string;
};
/** The newest package of each kind a lesson had. It plays the one of its own kind. */
export type ShownPackages = Partial<Record<PackageKind, ShownPackage>>;

export interface PackageSeen {
  /**
   * The package that was shown to who sends another one, and null when none was. Left out by those
   * who do not say.
   */
  packageSeen?: string | null;
  /** Publication state shown for a whole-course upload. Omitted by older editors. */
  courseWasPublished?: boolean;
}

interface Replaced extends PackageSeen {
  courseId: string;
  /** Null for the content of a course without modules. */
  itemId: string | null;
  /** What is opened there now. */
  kind: string | null;
  actor?: Pick<AuditActor, 'id'>;
}

/**
 * Whether somebody else changed the package since it was shown. One of their own is no reason to
 * stop: it is what an upload left whose answer got lost, and that is sent again.
 */
export async function isPackageReplaced(
  db: Database | Transaction,
  { courseId, itemId, kind, packageSeen, actor }: Replaced,
): Promise<boolean> {
  if (packageSeen === undefined) {
    return false;
  }
  const now = isPackageKind(kind) ? await packageNow(db, kind, courseId, itemId) : undefined;
  if ((now?.id ?? null) === packageSeen) {
    return false;
  }
  return !now?.uploadedBy || now.uploadedBy !== actor?.id;
}

const KINDS = Object.keys(PACKAGES) as PackageKind[];

/** What the lessons of a course play, by their ids. A course that is one part has its own id. */
export async function packagesPlayed(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<Map<string, ShownPackages>> {
  const played = new Map<string, ShownPackages>();
  for (const kind of KINDS) {
    const packages = PACKAGES[kind] as ScormPackages;
    const { itemId, id, title, createdAt } = packages;
    const note =
      kind === 'scorm' ? sql<string | null>`${packages.lessonOrder}->>'note'` : sql<null>`null`;
    const newest = await db
      .selectDistinctOn([itemId], { itemId, note, played: { id, title, createdAt } })
      .from(packages)
      .where(and(eq(packages.organisationId, organisationId), eq(packages.courseId, courseId)))
      .orderBy(itemId, desc(packages.version));
    for (const row of newest) {
      const at = row.itemId ?? courseId;
      const prerequisiteNote = row.note;
      played.set(at, {
        ...played.get(at),
        [kind]: { ...row.played, ...(prerequisiteNote && { prerequisiteNote }) },
      });
    }
  }
  return played;
}
