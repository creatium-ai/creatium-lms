import { max } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { addPackageFiles } from '../package-files.js';
import { packagesOf } from '../played.js';
import { type NewScormPackage, type ScormPackageRow } from './packages.js';

const { scormPackages } = schema;

const ofItem = (itemId: string | null) => (itemId === null ? {} : { itemId });

async function nextVersion(tx: Transaction, courseId: string, itemId: string | null) {
  const [{ latest }] = await tx
    .select({ latest: max(scormPackages.version) })
    .from(scormPackages)
    .where(packagesOf(scormPackages, courseId, itemId));
  return (latest ?? 0) + 1;
}

/** Writes the record of a package whose place in the course is known, and of its files. */
export async function insertPackage(
  tx: Transaction,
  actor: AuditActor,
  added: NewScormPackage,
  itemId: string | null,
): Promise<ScormPackageRow> {
  const { files, target: _target, deletionSeen: _deletion, packageSeen: _seen, ...values } = added;
  const version = await nextVersion(tx, values.courseId, itemId);
  const [row] = await tx
    .insert(scormPackages)
    .values({
      ...values,
      organisationId: actor.organisationId,
      itemId,
      version,
      fileCount: files.length,
      uploadedBy: actor.type === 'scim_token' ? null : actor.id,
    })
    .returning();
  await addPackageFiles(tx, 'scorm', row.id, files);
  await recordAudit(tx, actor, {
    action: 'course.scorm_package_added',
    targetId: values.courseId,
    details: {
      ...(row.lessonOrder?.note && {
        prerequisite: row.lessonOrder.rule ? 'followed' : 'unsupported',
      }),
      version: String(row.version),
      scormVersion: row.scormVersion,
      ...ofItem(itemId),
    },
  });
  return row;
}
