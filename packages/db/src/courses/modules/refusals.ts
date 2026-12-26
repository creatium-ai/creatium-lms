import { type Transaction } from '../../audit.js';
import { holdLessonFiles } from '../../lesson-files/read.js';
import { haveAllPages } from '../../lesson-pages/read.js';
import { type CourseRow } from '../authoring.js';
import { type ModulePlan } from './plan.js';
import { type Ready, type SaveModulesResult } from './save.js';
import { canBePublished, closedItem, DRAFT_ITEM_KINDS } from './values.js';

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
  const closed = published
    ? closedItem(modules)
    : closedItem([{ items: plan.items.added }], DRAFT_ITEM_KINDS);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  return published && !canBePublished(modules) ? { status: 'not_launchable' } : undefined;
}

/** Refuses a page or a file that is not the company's. A file is held, so the sweep leaves it. */
export async function refusalOfParts(
  tx: Transaction,
  { organisationId }: CourseRow,
  plan: ModulePlan,
): Promise<SaveModulesResult | undefined> {
  if (!(await haveAllPages(tx, organisationId, pagesOf(plan)))) {
    return { status: 'no_such_page' };
  }
  const [fileId] = await holdLessonFiles(tx, organisationId, filesOf(plan));
  return fileId === undefined ? undefined : { status: 'no_such_file', fileId };
}
