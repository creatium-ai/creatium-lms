import { and, eq, inArray } from 'drizzle-orm';
import { haveSkills } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import { filesOfItem } from '../../lesson-files/of-item.js';
import { isWrittenSince } from '../../lesson-files/page-since.js';
import { holdLessonFiles } from '../../lesson-files/read.js';
import { holdPages } from '../../lesson-pages/hold.js';
import { haveAllPages } from '../../lesson-pages/read.js';
import { courseGroupSets } from '../../schema.js';
import { type CourseRow } from '../authoring.js';
import { shownIn } from '../items/shown.js';
import { type SeesPeople } from '../people-rules/names.js';
import { peopleRefusal } from '../people-rules/refusal.js';
import { hasCircle, namesUnknown, type WaitingModules } from './circle.js';
import { type HeldItems } from './fill.js';
import { packageRefusal } from './own-packages.js';
import { type ModulePlan } from './plan.js';
import { type Ready, type SaveModulesResult } from './save.js';
import { canBePublished, isAllHidden } from './publishable.js';
import { closedItem } from './values.js';

const pagesOf = ({ items }: ModulePlan): string[] =>
  [...items.added, ...items.changed].flatMap(({ pageId }) => pageId ?? []);

const filesOf = ({ items }: ModulePlan): string[] =>
  [...items.added, ...items.changed].flatMap(filesOfItem);

/** Refuses items that nobody could open or finish. */
export function refusalOfItems(
  { published }: CourseRow,
  { plan, modules }: Ready,
): SaveModulesResult | undefined {
  if (published && isAllHidden(modules)) {
    return { status: 'shown_lesson' };
  }
  const lessons = shownIn(modules);
  if (lessons.length && lessons.every((item) => item.optional)) {
    return { status: 'required_lesson' };
  }
  // One that was there before stays while the course is unpublished: its author can take it out.
  const closed = closedItem(published ? modules : [{ items: plan.items.added }]);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  return published && !canBePublished(modules) ? { status: 'not_launchable' } : undefined;
}

/** Refuses conditions that name nothing in this course, and those that wait for each other. */
function refusalOfConditions(
  { modules }: Ready,
  before: WaitingModules,
): SaveModulesResult | undefined {
  if (namesUnknown(modules, before)) {
    return { status: 'unknown' };
  }
  return hasCircle(modules) ? { status: 'waits_in_circle' } : undefined;
}

/** Refuses a change of when something opens, or for whom, that cannot be or is not theirs to make. */
export async function refusalOfOpening(
  tx: Transaction,
  { organisationId }: CourseRow,
  ready: Ready,
  { before, sees }: { before: WaitingModules; sees?: SeesPeople },
): Promise<SaveModulesResult | undefined> {
  const refused = refusalOfConditions(ready, before);
  if (refused) {
    return refused;
  }
  const status = await peopleRefusal(tx, organisationId, { now: ready.modules, before }, sees);
  return status && { status };
}

/** Refuses an assessment of a skill that is gone. The others are held until it is saved. */
export async function refusalOfSkills(
  tx: Transaction,
  { organisationId }: CourseRow,
  { plan: { items } }: Ready,
): Promise<SaveModulesResult | undefined> {
  const areThere = await haveSkills(tx, organisationId, [...items.added, ...items.changed]);
  return areThere ? undefined : { status: 'no_such_skill' };
}

/** Refuses a lesson for groups of another course, or for a set that was deleted meanwhile. */
export async function refusalOfGroups(
  tx: Transaction,
  { id: courseId, organisationId }: CourseRow,
  { plan: { items } }: Ready,
): Promise<SaveModulesResult | undefined> {
  const named = [...items.added, ...items.changed].flatMap(({ groupSetId }) => groupSetId ?? []);
  const ids = [...new Set(named)];
  const areHere = and(
    eq(courseGroupSets.courseId, courseId),
    eq(courseGroupSets.organisationId, organisationId),
    inArray(courseGroupSets.id, ids),
  );
  return ids.length === 0 || (await tx.$count(courseGroupSets, areHere)) === ids.length
    ? undefined
    : { status: 'no_such_group_set' };
}

/** Refuses an item that starts to play a package and has none. */
export async function refusalOfPackages(
  tx: Transaction,
  course: CourseRow,
  { plan }: Ready,
  held: HeldItems,
): Promise<SaveModulesResult | undefined> {
  const playedBefore = (id: string) => held.get(id)?.kind === 'scorm';
  const status = await packageRefusal(tx, course.id, plan.items, playedBefore);
  return status && { status };
}

/** The pages that a file takes the place of. One can be around a SCORM package. */
const replacedPages = ({ items }: ModulePlan, held: HeldItems) =>
  items.changed.flatMap(({ id, fileId }) => {
    const pageId = held.get(id)?.pageId;
    return fileId && pageId ? [{ id, fileId, pageId }] : [];
  });

/** Refuses a file for the place of a page with words its author has not seen. */
async function refusalOfLateFile(
  tx: Transaction,
  { plan, modules }: Ready,
  held: HeldItems,
): Promise<SaveModulesResult | undefined> {
  for (const { id, ...replaced } of replacedPages(plan, held)) {
    if (await isWrittenSince(tx, replaced)) {
      const places = modules.map(({ items }) => items.findIndex((item) => item.id === id));
      const module = places.findIndex((item) => item >= 0);
      return { status: 'item_changed', at: { module, item: places[module] } };
    }
  }
  return undefined;
}

/**
 * Refuses a page or a file that is not the company's, and a file that came too late. A file is held,
 * so the sweep leaves it.
 */
export async function refusalOfParts(
  tx: Transaction,
  { organisationId }: CourseRow,
  ready: Ready,
  held: HeldItems,
): Promise<SaveModulesResult | undefined> {
  const named = pagesOf(ready.plan);
  const replaced = replacedPages(ready.plan, held).map(({ pageId }) => pageId);
  // All pages at once, as `holdPages` has one order, and before the files: see `isWrittenSince`.
  const areThere =
    (await haveAllPages(tx, organisationId, named)) &&
    (await holdPages(tx, [...named, ...replaced]));
  if (!areThere) {
    return { status: 'no_such_page' };
  }
  const late = await refusalOfLateFile(tx, ready, held);
  const [fileId] = await holdLessonFiles(tx, organisationId, filesOf(ready.plan));
  return fileId === undefined ? late : { status: 'no_such_file', fileId };
}
