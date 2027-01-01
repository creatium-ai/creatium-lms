import { and, desc, eq } from 'drizzle-orm';
import { addonPart } from '../../addons/seen.js';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type CourseRow } from '../authoring.js';
import { findItem } from '../items/launch.js';
import { asOneItem, modulesOf, type MyItem, type MyModule } from '../items/outline.js';
import { type CourseItemRow } from '../modules/values.js';
import { type MyCourse, toSeenCourse } from '../my-course.js';
import { notDeleted } from '../not-deleted.js';

const { cmi5Packages, courses, scormPackages } = schema;

/** A course of the organisation, published or not. Whoever asks may change its courses. */
export interface CourseToPreview {
  organisationId: string;
  courseId: string;
}

async function findCourse(
  tx: Transaction,
  { organisationId, courseId }: CourseToPreview,
): Promise<CourseRow | undefined> {
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted));
  return course;
}

/** Where a package plays, when that is not here. */
interface Elsewhere {
  atCreatium?: true;
  onOtherSite?: true;
}

export interface PreviewOutline {
  course: MyCourse['course'];
  /** Its lessons open in order. The modules have the rules of packages alone. */
  inOrder: boolean;
  modules: (Omit<MyModule, 'items'> & { items: (MyItem & Elsewhere)[] })[];
}

/** The lessons whose newest package Creatium made. One without modules has its course's id. */
async function lessonsAtCreatium(tx: Transaction, courseId: string): Promise<Set<string>> {
  const { itemId, version, mayRecord } = scormPackages;
  const newest = await tx
    .selectDistinctOn([itemId], { itemId, mayRecord })
    .from(scormPackages)
    .where(eq(scormPackages.courseId, courseId))
    .orderBy(itemId, desc(version));
  return new Set(newest.filter((one) => one.mayRecord).map((one) => one.itemId ?? courseId));
}

/** The same of those whose content is on another site. The upload noted it as a warning. */
async function lessonsOnOtherSites(tx: Transaction, courseId: string): Promise<Set<string>> {
  const { itemId, version, warnings } = cmi5Packages;
  const newest = await tx
    .selectDistinctOn([itemId], { itemId, warnings })
    .from(cmi5Packages)
    .where(eq(cmi5Packages.courseId, courseId))
    .orderBy(itemId, desc(version));
  const outside = newest.filter((one) => one.warnings.includes('external-url'));
  return new Set(outside.map((one) => one.itemId ?? courseId));
}

/** What a course is made of, as someone sees it who has not started. */
export async function previewOutline(
  tx: Transaction,
  asked: CourseToPreview,
): Promise<PreviewOutline | undefined> {
  const found = await findCourse(tx, asked);
  if (!found) {
    return undefined;
  }
  const course = { ...toSeenCourse(found, null), ...(await addonPart(tx, found.ltiToolId)) };
  const modules = found.hasModules
    ? await modulesOf(tx, { courseId: found.id, enrolmentId: null, rulesOnly: true })
    : asOneItem({ course, state: 'not_started', attempt: null });
  const atCreatium = await lessonsAtCreatium(tx, found.id);
  const onOtherSites = await lessonsOnOtherSites(tx, found.id);
  const withPlace = (item: MyItem): MyItem & Elsewhere => ({
    ...item,
    ...(item.kind === 'scorm' && atCreatium.has(item.id) && { atCreatium: true as const }),
    ...(item.kind === 'cmi5' && onOtherSites.has(item.id) && { onOtherSite: true as const }),
  });
  return {
    course,
    inOrder: found.hasModules && found.inOrder,
    modules: modules.map((module) => ({ ...module, items: module.items.map(withPlace) })),
  };
}

/** `item` is null for a course that was never divided: it is its own one lesson. */
export type PreviewItem =
  | { status: 'found'; course: CourseRow; item: CourseItemRow | null }
  | { status: 'not_found' | 'item_not_found' };

/** One lesson of a course, with what it opens. */
export async function previewItem(
  tx: Transaction,
  { itemId, ...asked }: CourseToPreview & { itemId: string },
): Promise<PreviewItem> {
  const course = await findCourse(tx, asked);
  if (!course) {
    return { status: 'not_found' };
  }
  if (!course.hasModules && itemId.toLowerCase() === course.id) {
    return { status: 'found', course, item: null };
  }
  const item = await findItem(tx, { courseId: course.id, itemId });
  return item ? { status: 'found', course, item } : { status: 'item_not_found' };
}
