import { randomUUID } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type CourseRow } from '../authoring.js';
import { type Opening, openingOf } from '../items/opening.js';
import { settleCourse } from '../items/total.js';
import { type DeletionSeen, isDeletedSince } from '../last-deletion.js';
import { itemTitle, type PackagePlace, type PlaceRefusal, uploaded } from './packages.js';
import { itemsWhere } from './room.js';
import { appendRefusal, holdForItems } from './publish.js';
import { nextRevision } from './revision.js';

const { courseItems, courseModules } = schema;
const { MAX_COURSE_ITEMS, MAX_COURSE_MODULES, MAX_MODULE_ITEMS } = schema;

/** Lessons that belong together. Without a title they go at the end of the module uploaded to. */
export interface LessonGroup<L> {
  title: string | null;
  lessons: L[];
}

export interface LessonsPlace extends DeletionSeen {
  moduleId: string;
  revisionSeen?: number;
  wasPublished?: boolean;
  kind?: PackagePlace['kind'];
  /** Left out for cmi5, and for SCORM that reports. */
  scormVersion?: PackagePlace['scormVersion'];
  /** Only the first can be without a title; each of the others becomes a module after it. */
  groups: readonly LessonGroup<{ title: string }>[];
}

/** `modules_full`: the course cannot hold that many more modules. */
export type LessonsRefusal = PlaceRefusal | 'modules_full';

/** `itemIds` has one new item for each lesson, in order. */
export type PlacedLessons =
  { status: 'placed'; course: CourseRow; itemIds: string[] } | { status: LessonsRefusal };

type Module = Pick<typeof courseModules.$inferSelect, 'id' | 'position' | 'hidden'> & Opening;

/** What stands in the way, asked before anything is written. */
async function noRoom(
  tx: Transaction,
  { courseId, groups }: LessonsPlace,
  held: number,
): Promise<LessonsRefusal | undefined> {
  const sizes = groups.map(({ title, lessons }) => lessons.length + (title === null ? held : 0));
  if (sizes.some((size) => size > MAX_MODULE_ITEMS)) {
    return 'module_full';
  }
  const added = groups.reduce((sum, { lessons }) => sum + lessons.length, 0);
  if ((await tx.$count(courseItems, itemsWhere(courseId))) + added > MAX_COURSE_ITEMS) {
    return 'course_full';
  }
  const modules = await tx.$count(courseModules, eq(courseModules.courseId, courseId));
  const more = groups.filter(({ title }) => title !== null).length;
  return modules + more > MAX_COURSE_MODULES ? 'modules_full' : undefined;
}

/** Makes the new modules right after the one uploaded to, hidden and dated like it, and gives their ids. */
async function addModules(
  tx: Transaction,
  { organisationId, courseId, kind = 'scorm' }: LessonsPlace,
  after: Module,
  titles: readonly string[],
): Promise<string[]> {
  if (titles.length === 0) {
    return [];
  }
  const later = and(
    eq(courseModules.courseId, courseId),
    gt(courseModules.position, after.position),
  );
  await tx
    .update(courseModules)
    .set({ position: sql`${courseModules.position} + ${titles.length}` })
    .where(later);
  const rows = titles.map((title, at) => ({
    id: randomUUID(),
    organisationId,
    courseId,
    title: itemTitle(title, kind),
    position: after.position + 1 + at,
    hidden: after.hidden,
    ...openingOf(after),
  }));
  await tx.insert(courseModules).values(rows);
  return rows.map(({ id }) => id);
}

async function addItems(
  tx: Transaction,
  place: LessonsPlace,
  module: Module,
  held: number,
): Promise<string[]> {
  const { organisationId, courseId, groups, kind = 'scorm', scormVersion } = place;
  const titles = groups.flatMap(({ title }) => (title === null ? [] : [title]));
  const added = await addModules(tx, place, module, titles);
  const moduleIds = titles.length < groups.length ? [module.id, ...added] : added;
  const items = groups.flatMap(({ title: named, lessons }, group) =>
    lessons.map(({ title }, at) => ({
      ...uploaded({ kind, scormVersion }),
      id: randomUUID(),
      organisationId,
      courseId,
      moduleId: moduleIds[group],
      title: itemTitle(title, kind),
      position: at + (named === null ? held : 0),
    })),
  );
  await tx.insert(courseItems).values(items);
  return items.map(({ id }) => id);
}

/** Makes an item for every lesson of one package. Locks the course to the end, as `placePackage`. */
export async function placeLessons(tx: Transaction, place: LessonsPlace): Promise<PlacedLessons> {
  const { organisationId, courseId, moduleId } = place;
  const course = await holdForItems(tx, organisationId, courseId);
  if (!course || (await isDeletedSince(tx, place))) {
    return { status: 'not_found' };
  }
  const refusal = appendRefusal(course, place.revisionSeen, place.wasPublished);
  if (refusal) {
    return refusal;
  }
  if (!course.hasModules) {
    return { status: 'not_divided' };
  }
  const [module] = await tx
    .select({
      id: courseModules.id,
      position: courseModules.position,
      hidden: courseModules.hidden,
      opensAt: courseModules.opensAt,
      opensAfterDays: courseModules.opensAfterDays,
      opensWhen: courseModules.opensWhen,
      opensFor: courseModules.opensFor,
    })
    .from(courseModules)
    .where(and(eq(courseModules.id, moduleId), eq(courseModules.courseId, courseId)));
  if (!module) {
    return { status: 'no_place' };
  }
  const inModule = and(itemsWhere(courseId), eq(courseItems.moduleId, moduleId));
  const held = await tx.$count(courseItems, inModule);
  const refused = await noRoom(tx, place, held);
  if (refused) {
    return { status: refused };
  }
  const itemIds = await addItems(tx, place, module, held);
  if (course.published) {
    await settleCourse(tx, courseId);
  }
  return { status: 'placed', course: await nextRevision(tx, courseId), itemIds };
}
