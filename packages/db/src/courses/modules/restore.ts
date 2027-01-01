import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../authoring.js';
import { isRequired, THE_ITEM } from '../items/shown.js';
import { settleCourse } from '../items/total.js';
import { timeText } from '../raw.js';
import { type OpensWhen } from '../items/opens-when.js';
import { hasCircle, withoutLesson } from './circle.js';
import { itemsWhere } from './room.js';
import { holdForItems } from './publish.js';
import { readModules, type ReadModules } from './read.js';
import { canComeBack } from './removed.js';
import { nextRevision } from './revision.js';
import { lessonsWithoutTool, overHttps, type MayOpenAt } from './tools.js';
import { canLaunchItem, closedItem, type CourseItemRow, type NamedItem } from './values.js';

const { courseItems, courseModules, MAX_COURSE_ITEMS, MAX_MODULE_ITEMS } = schema;

export interface RemovedItemPlace {
  courseId: string;
  itemId: string;
  /** The one the caller saw in the list. Without it, nobody knows what they mean to bring back. */
  removal: string | undefined;
  /** True only when the caller saw that the course was published. */
  wasPublished?: boolean;
}

/**
 * `removed_again`: it came back since the removal that was seen, and what waits there now is newer.
 * `module_full`: the last module holds no more. `not_launchable`: the course is published, and the
 * length of this video is not known.
 */
export type RestoreItemRefusal =
  | 'not_found'
  | 'published_meanwhile'
  | 'item_not_found'
  | 'removed_again'
  | 'module_full'
  | 'course_full'
  | 'required_lesson'
  | 'not_launchable';

export type RestoreItemResult =
  | { status: 'restored'; course: ReadModules }
  | { status: 'not_openable' | 'tool_removed'; item: NamedItem }
  | { status: RestoreItemRefusal };

async function removedItem(
  tx: Transaction,
  { courseId, itemId }: RemovedItemPlace,
): Promise<(CourseItemRow & { removal: string }) | undefined> {
  const mine = and(eq(courseItems.id, itemId), eq(courseItems.courseId, courseId));
  const [item] = await tx
    .select({ ...getTableColumns(courseItems), removal: timeText(sql`${courseItems.removedAt}`) })
    .from(courseItems)
    .where(and(mine, canComeBack))
    .for('update');
  return item;
}

/** The last module, made when there is none: under the name of the course, as when it is divided. */
async function lastModule(
  tx: Transaction,
  { id: courseId, organisationId, title }: CourseRow,
): Promise<string> {
  const [last] = await tx
    .select({ id: courseModules.id })
    .from(courseModules)
    .where(eq(courseModules.courseId, courseId))
    .orderBy(desc(courseModules.position))
    .limit(1);
  if (last) {
    return last.id;
  }
  const [made] = await tx
    .insert(courseModules)
    .values({ organisationId, courseId, title, position: 0 })
    .returning({ id: courseModules.id });
  return made.id;
}

/** What learners could not do with it, asked only of a published course. */
async function notForLearners(
  tx: Transaction,
  item: CourseItemRow,
  mayOpenAt: MayOpenAt,
): Promise<Exclude<RestoreItemResult, { status: 'restored' }> | undefined> {
  const modules = [{ items: [item] }];
  const closed = closedItem(modules);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  if (!canLaunchItem(item)) {
    return { status: 'not_launchable' };
  }
  const withoutTool = (await lessonsWithoutTool(tx, item.organisationId, modules)).at(0);
  if (withoutTool) {
    return { status: 'tool_removed', item: withoutTool };
  }
  if (item.kind === 'lti' && (!item.contentUrl || !mayOpenAt(item.contentUrl))) {
    return { status: 'not_openable', item: { id: item.id, title: item.title } };
  }
  return undefined;
}

/**
 * While it was away, others may have been set to wait for what it waits for. Then it comes back
 * without its conditions, and nothing waits for it any more.
 */
async function dropCircle(tx: Transaction, course: CourseRow, itemId: string): Promise<void> {
  const { modules } = await readModules(tx, { ...course, hasModules: true });
  if (!hasCircle(modules)) {
    return;
  }
  const less = ({ id, opensWhen = null }: { id: string; opensWhen?: OpensWhen | null }) => ({
    opensWhen: id === itemId ? null : withoutLesson(opensWhen, itemId),
  });
  for (const module of modules) {
    await tx.update(courseModules).set(less(module)).where(eq(courseModules.id, module.id));
    for (const item of module.items) {
      await tx.update(courseItems).set(less(item)).where(eq(courseItems.id, item.id));
    }
  }
}

async function putBack(
  tx: Transaction,
  actor: AuditActor,
  course: CourseRow,
  item: CourseItemRow,
): Promise<RestoreItemResult> {
  const { id: courseId, published } = course;
  const required = and(itemsWhere(courseId), isRequired(THE_ITEM));
  if (item.optional && !item.hidden && (await tx.$count(courseItems, required)) === 0) {
    return { status: 'required_lesson' };
  }
  if ((await tx.$count(courseItems, itemsWhere(courseId))) >= MAX_COURSE_ITEMS) {
    return { status: 'course_full' };
  }
  const moduleId = await lastModule(tx, course);
  const inModule = and(itemsWhere(courseId), eq(courseItems.moduleId, moduleId));
  const position = await tx.$count(courseItems, inModule);
  if (position >= MAX_MODULE_ITEMS) {
    return { status: 'module_full' };
  }
  await tx
    .update(courseItems)
    .set({ moduleId, position, removedAt: null })
    .where(eq(courseItems.id, item.id));
  await dropCircle(tx, course, item.id);
  if (published) {
    await settleCourse(tx, courseId);
  }
  const details = { itemId: item.id };
  await recordAudit(tx, actor, { action: 'course.item_restored', targetId: courseId, details });
  const saved = await readModules(tx, await nextRevision(tx, courseId));
  return { status: 'restored', course: saved };
}

/** Puts an item that was taken out at the end of the last module, with the work people did in it. */
export const restoreItem = (
  db: Database,
  actor: AuditActor,
  place: RemovedItemPlace,
  mayOpenAt: MayOpenAt = overHttps,
): Promise<RestoreItemResult> =>
  db.transaction(async (tx) => {
    const course = await holdForItems(tx, actor.organisationId, place.courseId);
    if (!course) {
      return { status: 'not_found' };
    }
    const item = await removedItem(tx, place);
    if (!item) {
      return { status: 'item_not_found' };
    }
    if (item.removal !== place.removal) {
      return { status: 'removed_again' };
    }
    if (course.published && place.wasPublished !== true) {
      return { status: 'published_meanwhile' };
    }
    const refused = course.published ? await notForLearners(tx, item, mayOpenAt) : undefined;
    return refused ?? putBack(tx, actor, course, item);
  });
