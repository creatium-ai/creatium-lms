import { and, desc, eq, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { cmi5Packages } from '../../schema.js';
import type * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { isPackageKind, type PackageKind, packageNow, PACKAGES } from '../copy/contents.js';
import { isH5p } from '../scorm/rule.js';

type ScormPackages = typeof schema.scormPackages;

export type ShownPackage = Pick<ScormPackages['$inferSelect'], 'id' | 'title' | 'createdAt'> & {
  prerequisiteNote?: string;
  /** Cmi5 content that is over once it is finished, also without a pass: see `isOver`. */
  finishIsEnough?: true;
  /** Left out for everything but H5P. */
  format?: 'h5p';
};
/** The newest package of each kind a lesson had. It plays the one of its own kind. */
export type ShownPackages = Partial<Record<PackageKind, ShownPackage>>;

export interface PackageSeen {
  /**
   * The package that was shown to who sends another one, and null when none was. Left out by those
   * who do not say.
   */
  packageSeen?: string | null;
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

// Postgres refuses to take apart JSON with a zero character in it. Then it is not known.
const NUL = '\\u0000';
const finishIsEnough = sql<
  boolean | null
>`case when strpos(${cmi5Packages.structure}::text, ${NUL}) = 0
  then ${cmi5Packages.structure}->'aus'->0->>'moveOn'
    not in ('Passed', 'CompletedAndPassed') end`;

const KINDS = Object.keys(PACKAGES) as PackageKind[];

/** Said only of H5P: everything else is what its kind is called. */
const formatOf = (kind: PackageKind) =>
  kind === 'scorm'
    ? sql<'h5p' | null>`case when ${isH5p(sql`${PACKAGES.scorm.scormVersion}`)} then 'h5p' end`
    : sql<null>`null`;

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
    const enough = kind === 'cmi5' ? finishIsEnough : sql<null>`null`;
    const format = formatOf(kind);
    const newest = await db
      .selectDistinctOn([itemId], {
        ...{ itemId, note, enough, format },
        played: { id, title, createdAt },
      })
      .from(packages)
      .where(and(eq(packages.organisationId, organisationId), eq(packages.courseId, courseId)))
      .orderBy(itemId, desc(packages.version));
    for (const row of newest) {
      const at = row.itemId ?? courseId;
      const { note: prerequisiteNote, format: madeWith } = row;
      played.set(at, {
        ...played.get(at),
        [kind]: {
          ...row.played,
          ...(prerequisiteNote && { prerequisiteNote }),
          ...(row.enough && { finishIsEnough: true as const }),
          ...(madeWith && { format: madeWith }),
        },
      });
    }
  }
  return played;
}
