import { holdCompanyStorage } from '../../company-storage.js';
import { type AuditActor } from '../../audit.js';
import type { ScormOrder } from './order.js';
import type * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../authoring.js';
import { type PackageSeen } from '../modules/package-seen.js';
import { type PackageTarget, placePackage, type PlaceRefusal } from '../modules/packages.js';
import { insertPackage } from './insert.js';

export type ScormPackageRow = typeof schema.scormPackages.$inferSelect;
export type ScormVersionName = ScormPackageRow['scormVersion'];

export interface NewScormFile {
  path: string;
  pathKey: string;
  size: number;
  contentType: string;
}

export interface NewScormPackage {
  id: string;
  courseId: string;
  /** What `lastDeletionOf` gave before the upload was read. */
  deletionSeen?: string | null;
  packageSeen?: PackageSeen['packageSeen'];
  revisionSeen?: number;
  /** Its place in a course made of modules. */
  target?: PackageTarget;
  scormVersion: ScormVersionName;
  title: string;
  launchHref: string;
  settings: Record<string, unknown>;
  lessonOrder?: ScormOrder;
  warnings: string[];
  mayRecord?: boolean;
  totalBytes: number;
  storagePrefix: string;
  files: readonly NewScormFile[];
}

export type AddScormPackageResult =
  { status: 'added'; course: CourseRow; package: ScormPackageRow } | { status: PlaceRefusal };

/** Makes an unpacked package the one its course, or an item of it, plays: that becomes SCORM. */
export async function addScormPackage(
  db: Database,
  actor: AuditActor,
  added: NewScormPackage,
): Promise<AddScormPackageResult> {
  return db.transaction(async (tx) => {
    const { organisationId } = actor;
    const placed = await placePackage(tx, { ...added, organisationId, actor, kind: 'scorm' });
    if (placed.status !== 'placed') {
      return placed;
    }
    await holdCompanyStorage(tx, organisationId, added.totalBytes);
    const row = await insertPackage(tx, actor, added, placed.itemId);
    return { status: 'added', course: placed.course, package: row };
  });
}
