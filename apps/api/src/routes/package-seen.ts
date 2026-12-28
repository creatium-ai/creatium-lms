import { type PackageSeen } from '@open-lms/contracts';
import {
  type AuditActor,
  type Database,
  findCourseModules,
  isPackageReplaced,
  type PackageSeen as WasSeen,
  packagesPlayed,
  type PackageTarget,
  type ReadModules,
  type ShownItem,
  type ShownPackages,
} from '@open-lms/db';
import { changedMeanwhile } from '../http/changed-meanwhile.js';

export const packageChanged = () => changedMeanwhile('this package', ['package']);

/** What the sender was shown, as the database compares it. */
export const seenOf = ({ seenPackage }: PackageSeen): string | null | undefined =>
  seenPackage === 'none' ? null : seenPackage;

interface Shown extends WasSeen {
  courseId: string;
  target?: PackageTarget;
}

/** What the lesson, or the whole course, opens now. Undefined: the upload is refused at its end. */
function openedAt({ modules }: ReadModules, itemId: string | undefined) {
  const isDivided = modules.some(({ title }) => title !== null);
  if (isDivided && itemId === undefined) {
    return undefined;
  }
  const items = modules.flatMap((module) => module.items);
  const item = itemId === undefined ? items[0] : items.find(({ id }) => id === itemId);
  return { itemId: isDivided && item ? item.id : null, kind: item?.kind ?? null };
}

/** Asked before the file is read. It is asked again when the package takes its place. */
export async function assertNotReplaced(
  db: Database,
  actor: AuditActor,
  { courseId, target, packageSeen }: Shown,
): Promise<void> {
  if (packageSeen === undefined || (target && 'moduleId' in target)) {
    return;
  }
  const course = await findCourseModules(db, actor.organisationId, courseId);
  const opened = course && openedAt(course, target?.itemId);
  if (opened && (await isPackageReplaced(db, { courseId, ...opened, packageSeen, actor }))) {
    throw packageChanged();
  }
}

const isPackage = (kind: string): kind is keyof ShownPackages =>
  kind === 'scorm' || kind === 'cmi5';

/** Tells the package that each item of a course plays, and null for one that plays none. */
export async function packageTeller(
  db: Database,
  organisationId: string,
  courseId: string,
  items: readonly Pick<ShownItem, 'kind'>[],
) {
  const hasOne = items.some(({ kind }) => isPackage(kind));
  const played = hasOne ? await packagesPlayed(db, organisationId, courseId) : undefined;
  return ({ id, kind }: Pick<ShownItem, 'id' | 'kind'>) => {
    const now = isPackage(kind) ? played?.get(id)?.[kind] : undefined;
    return now ? { ...now, createdAt: now.createdAt.toISOString() } : null;
  };
}
