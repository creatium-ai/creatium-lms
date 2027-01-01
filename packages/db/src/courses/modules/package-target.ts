import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../../audit.js';
import { courseItems } from '../../schema.js';
import type { CourseRow } from '../authoring.js';
import { isPackageReplaced } from './package-seen.js';
import type { PackagePlace, PackageTarget, UploadedContent } from './packages.js';
import { packageRefusal } from './publish.js';
import { itemsWhere } from './room.js';
import type { CourseItemRow } from './values.js';

/** An item that a file of this kind can go into. Only a SCORM package plays inside a written page. */
export async function itemFor(
  tx: Transaction,
  courseId: string,
  itemId: string,
  kind: UploadedContent['kind'],
): Promise<CourseItemRow | undefined> {
  const mine = and(itemsWhere(courseId), eq(courseItems.id, itemId));
  const [item] = await tx.select().from(courseItems).where(mine);
  // A video may take the place of what is written there: its author asked for that.
  return item?.pageId && kind === 'cmi5' ? undefined : item;
}

/** Compare the package under the course lock before offering a review of the publication alone. */
export async function targetRefusal(
  tx: Transaction,
  place: PackagePlace,
  course: CourseRow,
  target: PackageTarget,
) {
  if ('moduleId' in target) {
    return packageRefusal(course, place.revisionSeen, target.wasPublished);
  }
  const held = course.hasModules ? await itemFor(tx, course.id, target.itemId, place.kind) : course;
  if (held?.id === target.itemId) {
    // The only lesson of an undivided course keeps its packages under the course, without an item id.
    const itemId = course.hasModules ? held.id : null;
    if (await isPackageReplaced(tx, { ...place, itemId, kind: held.kind })) {
      return { status: 'package_changed' } as const;
    }
  }
  return packageRefusal(course, undefined, target.wasPublished);
}
