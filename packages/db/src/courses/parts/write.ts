import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { countsToRecord } from '../../audit-courses.js';
import { courseModules } from '../../schema.js';
import {
  copyItems,
  type CopiedItems,
  type CopyIds,
  type ItemToCopy,
  newIds,
  renamed,
} from '../copy/modules.js';
import { copyPackagesAt } from '../copy/packages.js';
import { openingOf } from '../items/opening.js';
import { settleCourse } from '../items/total.js';
import { packageRefusal } from '../modules/own-packages.js';
import { type ModuleCounts } from '../modules/plan.js';
import { readModules, type ReadModules } from '../modules/read.js';
import { nextRevision } from '../modules/revision.js';
import { type Chosen } from './index.js';
import { type Into } from './refusals.js';

type PackageStatus = NonNullable<Awaited<ReturnType<typeof packageRefusal>>>;

/** Found once the packages are there to look at, so it takes the whole copy back. */
export class OrderedPackageError extends Error {
  constructor(readonly status: PackageStatus) {
    super(status);
  }
}

const NO_CHANGES: ModuleCounts = {
  modulesAdded: 0,
  modulesChanged: 0,
  modulesRemoved: 0,
  itemsAdded: 0,
  itemsChanged: 0,
  itemsRemoved: 0,
};

/** Writes the new modules, and says where each lesson that is copied goes. */
async function placed(
  tx: Transaction,
  { course, modules, moduleId }: Into,
  chosen: Chosen,
  ids: CopyIds,
): Promise<ItemToCopy[]> {
  const { id: courseId, organisationId } = course;
  const added = chosen.modules.map((module, at) => ({
    ...{ module, at },
    id: ids.modules.get(module.id) ?? '',
  }));
  if (added.length > 0) {
    await tx.insert(courseModules).values(
      added.map(({ module: { title, hidden, textBelow, ...module }, at, id }) => ({
        id,
        organisationId,
        courseId,
        title,
        hidden,
        textBelow,
        ...openingOf(module),
        opensWhen: renamed(module.opensWhen, ids),
        position: modules.length + at,
      })),
    );
  }
  const start = modules.find(({ id }) => id === moduleId)?.items.length ?? 0;
  return [
    ...added.flatMap(({ module, id }) =>
      module.items.map((item, position) => ({ ...item, moduleId: id, position })),
    ),
    ...chosen.lessons.map((item, at) => ({ ...item, moduleId, position: start + at })),
  ];
}

/** The same stored files for the copies. What a course without modules plays is on the course. */
async function packagesFor(
  tx: Transaction,
  actor: AuditActor,
  { courseId, from }: { courseId: string; from: Chosen['from'] },
  copies: CopiedItems,
): Promise<void> {
  const places = [...copies].map(([itemId, { id, kind }]) => ({
    kind,
    itemId: from.hasModules ? itemId : null,
    newItemId: id,
  }));
  await copyPackagesAt(tx, actor, { from: from.id, to: courseId }, places);
  const added = [...copies.values()];
  const refused = await packageRefusal(tx, courseId, { added, changed: [] }, () => false);
  if (refused) {
    throw new OrderedPackageError(refused);
  }
}

/** Writes the copies, and answers the course with them. */
export async function addParts(
  tx: Transaction,
  actor: AuditActor,
  into: Into,
  chosen: Chosen,
): Promise<ReadModules> {
  const { course } = into;
  const lessons = [...chosen.modules.flatMap(({ items }) => items), ...chosen.lessons];
  const ids = { modules: newIds(chosen.modules), items: newIds(lessons) };
  const copies = await copyItems(tx, course, await placed(tx, into, chosen, ids), ids);
  await packagesFor(tx, actor, { courseId: course.id, from: chosen.from }, copies);
  if (course.published) {
    await settleCourse(tx, course.id);
  }
  const counts = {
    ...NO_CHANGES,
    modulesAdded: chosen.modules.length,
    itemsAdded: copies.size,
  };
  await recordAudit(tx, actor, {
    action: 'course.modules_changed',
    targetId: course.id,
    details: { ...countsToRecord(counts), copiedFrom: chosen.from.id },
  });
  return readModules(tx, await nextRevision(tx, course.id));
}
