import { and, eq } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { changeCourse, type CourseChangeResult, type CourseRow } from '../authoring.js';
import { recordDetached } from '../change-records.js';
import { settleCourse } from '../items/total.js';
import { type DeletionSeen, isDeletedSince } from '../last-deletion.js';
import { notDeleted } from '../not-deleted.js';
import { isAt } from '../played.js';
import { type ScormVersionName } from '../scorm/packages.js';
import { ruleOfPackage } from '../scorm/rule.js';
import { isPackageReplaced, type PackageSeen } from './package-seen.js';
import { holdForItems, isUnseen } from './publish.js';
import { nextRevision } from './revision.js';
import { itemsWhere, roomIn } from './room.js';
import { type CourseItemRow, itemColumns } from './values.js';

const { attempts, courseItems, courses } = schema;

/** Where an upload goes in a course made of modules: a new item at the end, or an item's place. */
export type PackageTarget = { moduleId: string } | { itemId: string };

export interface PackagePlace extends DeletionSeen, PackageSeen {
  kind: 'scorm' | 'cmi5';
  /** Left out for cmi5. It says how the lesson is done. */
  scormVersion?: ScormVersionName;
  /** What the package calls itself: a new item is called that. */
  title: string;
  /** Left out for a course that keeps its own content. */
  target?: PackageTarget;
  revisionSeen?: number;
  /** Who the record names when an uploaded video makes way for the package. */
  actor?: AuditActor;
}

/**
 * `no_place`: the module or the item is not in this course. `not_divided`: the course has no
 * modules yet, so it has to be saved with them first. `module_full` and `course_full`: no more
 * items fit in it. `package_changed`: somebody else put another package there since it was shown.
 */
export type PlaceRefusal =
  | Exclude<CourseChangeResult['status'], 'updated'>
  | 'no_place'
  | 'not_divided'
  | 'package_changed'
  | 'modules_changed'
  | 'module_full'
  | 'course_full';

/** `itemId` is null for the content of a course without modules. */
export type PlacedPackage =
  { status: 'placed'; course: CourseRow; itemId: string | null } | { status: PlaceRefusal };

type Uploaded = Pick<PackagePlace, 'kind' | 'scormVersion'>;

const contentOf = ({ kind, scormVersion }: Uploaded) => ({
  kind,
  contentUrl: null,
  completionRule: ruleOfPackage(scormVersion),
});

export const uploaded = (place: Uploaded) => itemColumns(contentOf(place));

/** What an upload puts in an item. */
export interface UploadedContent {
  kind: PackagePlace['kind'] | 'video';
  /** A new item is called that. */
  title: string;
  /** Given the item it takes the place of, when there is one. */
  columns: (held?: CourseItemRow) => ReturnType<typeof itemColumns>;
}

const UNNAMED = { scorm: 'SCORM package', cmi5: 'cmi5 package', video: 'Video' } as const;

const MAX_TITLE = 200;
const NOT_ONE_LINE = /[\p{Cc}\u2028\u2029]+/gu;
const HALF_A_CHARACTER = /[\uD800-\uDBFF]$/;

/** Text from elsewhere as one line that is not too long. */
export const inOneLine = (text: string, most: number): string =>
  text.replace(NOT_ONE_LINE, ' ').trim().slice(0, most).replace(HALF_A_CHARACTER, '').trim();

/** A title from an upload, as an item's title may be: one line, not empty and not too long. */
export const itemTitle = (title: string, kind: UploadedContent['kind']): string =>
  inOneLine(title, MAX_TITLE) || UNNAMED[kind];

/** An item that a file of this kind can go into. Only a SCORM package plays inside a written page. */
async function itemFor(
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

/** The item an upload takes the place of, or why it cannot. The caller holds the course. */
export async function itemToChange(
  tx: Transaction,
  courseId: string,
  itemId: string,
  kind: UploadedContent['kind'],
  /** How it would be done. Left out when that is the same for every upload of this kind. */
  rule?: CourseItemRow['completionRule'],
): Promise<CourseItemRow | 'no_place' | 'kind_in_use'> {
  const item = await itemFor(tx, courseId, itemId, kind);
  if (!item) {
    return 'no_place';
  }
  const isStarted = async () => (await tx.$count(attempts, isAt(itemId))) > 0;
  // SCORM and a content package are one kind, and who started one is not done as the other says.
  const isOther = item.kind !== kind || (rule !== undefined && item.completionRule !== rule);
  return isOther && (await isStarted()) ? 'kind_in_use' : item;
}

type Put = { itemId: string; replacedVideoId: string | null };
type PutRefusal = 'no_place' | 'module_full' | 'course_full' | 'kind_in_use';

async function addItem(
  tx: Transaction,
  { id: courseId, organisationId }: CourseRow,
  moduleId: string,
  { kind, title, columns }: UploadedContent,
): Promise<Put | PutRefusal> {
  const position = await roomIn(tx, courseId, moduleId);
  if (typeof position === 'string') {
    return position;
  }
  const place = { organisationId, courseId, moduleId, position };
  const [item] = await tx
    .insert(courseItems)
    .values({ ...place, ...columns(), title: itemTitle(title, kind) })
    .returning({ id: courseItems.id });
  return { itemId: item.id, replacedVideoId: null };
}

async function changeItem(
  tx: Transaction,
  { id: courseId }: CourseRow,
  itemId: string,
  { kind, columns }: UploadedContent,
): Promise<Put | PutRefusal> {
  const { completionRule } = columns();
  const item = await itemToChange(tx, courseId, itemId, kind, completionRule);
  if (typeof item === 'string') {
    return item;
  }
  await tx
    .update(courseItems)
    .set({ ...columns(item), libraryItemId: null })
    .where(eq(courseItems.id, item.id));
  await tx.delete(schema.assessmentSkills).where(eq(schema.assessmentSkills.courseItemId, item.id));
  return { itemId: item.id, replacedVideoId: item.videoId };
}

/** Puts an upload in a course made of modules. The caller has the course from `holdForItems`. */
export async function placeInModules(
  tx: Transaction,
  course: CourseRow,
  target: PackageTarget,
  content: UploadedContent,
): Promise<({ status: 'placed'; course: CourseRow } & Put) | { status: PutRefusal }> {
  const result = await ('moduleId' in target
    ? addItem(tx, course, target.moduleId, content)
    : changeItem(tx, course, target.itemId, content));
  if (typeof result === 'string') {
    return { status: result };
  }
  if (course.published) {
    await settleCourse(tx, course.id);
  }
  return { status: 'placed', course: await nextRevision(tx, course.id), ...result };
}

async function placeInItem(
  tx: Transaction,
  place: PackagePlace,
  course: CourseRow,
  target: PackageTarget,
): Promise<PlacedPackage> {
  const { kind, title, actor } = place;
  if ('itemId' in target) {
    const held = await itemFor(tx, course.id, target.itemId, kind);
    if (held && (await isPackageReplaced(tx, { ...place, itemId: held.id, kind: held.kind }))) {
      return { status: 'package_changed' };
    }
  }
  const placed = await placeInModules(tx, course, target, {
    kind,
    title,
    // What is written there stays, with the package in it.
    columns: (held) => ({ ...uploaded(place), pageId: held?.pageId ?? null }),
  });
  if (placed.status === 'placed' && actor) {
    const { itemId, replacedVideoId } = placed;
    await recordDetached(tx, actor, course.id, replacedVideoId, itemId);
  }
  return placed;
}

/** The content of a course without modules, which is also the item under the course's own id. */
async function placeInCourse(tx: Transaction, place: PackagePlace): Promise<PlacedPackage> {
  const { organisationId, courseId, actor } = place;
  // `changeCourse` asks for the same row, which is ours by then.
  // No key update, as there: a rule that enrols someone in it holds the company, asked for next.
  const theCourse = and(
    eq(courses.id, courseId),
    eq(courses.organisationId, organisationId),
    notDeleted,
  );
  const [held] = await tx
    .select({ kind: courses.kind, hasModules: courses.hasModules })
    .from(courses)
    .where(theCourse)
    .for('no key update');
  if (!held || (await isDeletedSince(tx, place))) {
    return { status: 'not_found' };
  }
  // One that was divided meanwhile is refused for that below.
  if (!held.hasModules && (await isPackageReplaced(tx, { ...place, itemId: null, ...held }))) {
    return { status: 'package_changed' };
  }
  const content = contentOf(place);
  const changed = await changeCourse(tx, organisationId, courseId, { content }, actor);
  return changed.status === 'updated'
    ? { status: 'placed', course: changed.course, itemId: null }
    : changed;
}

/**
 * Makes room for a package. Locks the course to the end, so two uploads at once get two versions
 * or two items, and nobody starts an item while its kind changes.
 */
export async function placePackage(tx: Transaction, place: PackagePlace): Promise<PlacedPackage> {
  const { organisationId, courseId, target } = place;
  if (!target) {
    return placeInCourse(tx, place);
  }
  const course = await holdForItems(tx, organisationId, courseId);
  if (!course || (await isDeletedSince(tx, place))) {
    return { status: 'not_found' };
  }
  if ('moduleId' in target && isUnseen(course, place.revisionSeen)) {
    return { status: 'modules_changed' };
  }
  if (course.hasModules) {
    return placeInItem(tx, place, course, target);
  }
  if ('moduleId' in target) {
    return { status: 'not_divided' };
  }
  return target.itemId === courseId ? placeInCourse(tx, place) : { status: 'no_place' };
}
