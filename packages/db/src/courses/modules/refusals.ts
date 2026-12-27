import { type Transaction } from '../../audit.js';
import { isWrittenSince } from '../../lesson-files/page-since.js';
import { holdLessonFiles } from '../../lesson-files/read.js';
import { haveAllPages } from '../../lesson-pages/read.js';
import { type CourseRow } from '../authoring.js';
import { type HeldItems } from './files.js';
import { type ModulePlan } from './plan.js';
import { type Ready, type SaveModulesResult } from './save.js';
import { canBePublished, closedItem } from './values.js';

const pagesOf = ({ items }: ModulePlan): string[] =>
  [...items.added, ...items.changed].flatMap(({ pageId }) => pageId ?? []);

const filesOf = ({ items }: ModulePlan): string[] =>
  [...items.added, ...items.changed].flatMap(({ fileId }) => fileId ?? []);

/** Refuses items that nobody could open or finish. */
export function refusalOfItems(
  { published }: CourseRow,
  { plan, modules }: Ready,
): SaveModulesResult | undefined {
  // One that was there before stays while the course is unpublished: its author can take it out.
  const closed = closedItem(published ? modules : [{ items: plan.items.added }]);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  return published && !canBePublished(modules) ? { status: 'not_launchable' } : undefined;
}

/** Refuses a file for the place of a page with words its author has not seen. */
async function refusalOfLateFile(
  tx: Transaction,
  { plan, modules }: Ready,
  held: HeldItems,
): Promise<SaveModulesResult | undefined> {
  for (const { id, fileId } of plan.items.changed) {
    const pageId = held.get(id)?.pageId;
    if (fileId && pageId && (await isWrittenSince(tx, { pageId, fileId }))) {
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
  if (!(await haveAllPages(tx, organisationId, pagesOf(ready.plan)))) {
    return { status: 'no_such_page' };
  }
  // The pages are held before the files: see `isWrittenSince`.
  const late = await refusalOfLateFile(tx, ready, held);
  const [fileId] = await holdLessonFiles(tx, organisationId, filesOf(ready.plan));
  return fileId === undefined ? late : { status: 'no_such_file', fileId };
}
