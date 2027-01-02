import { randomUUID } from 'node:crypto';
import { addCourseSkills, type Selection } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import { copyPages } from '../../lesson-pages/copy.js';
import { courseItems, courseModules } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { type OpeningCondition, type OpensWhen } from '../items/opens-when.js';
import { addDates, comingDatesOf } from '../sessions/copy.js';
import { itemsIn, modulesIn } from './contents.js';
import { type CopiedSets } from './groups.js';

type ItemRow = Omit<typeof courseItems.$inferSelect, 'createdAt' | 'updatedAt'>;
type NewItem = typeof courseItems.$inferInsert;

/** A lesson to copy, with the skills an assessment is about. */
export type ItemToCopy = ItemRow & Selection;

/** The kind and the new id of each item, by the id of the one it was copied from. */
export type CopiedItems = ReadonlyMap<string, Pick<ItemRow, 'id' | 'kind'>>;

type Ids = ReadonlyMap<string, string>;

/** The ids of the copies, by those of what they are copied from. */
export interface CopyIds {
  modules: Ids;
  items: Ids;
}

export const newIds = (rows: readonly { id: string }[]): Ids =>
  new Map(rows.map(({ id }) => [id, randomUUID()]));

/** The same conditions on the copies. What was not copied with them is not named. */
export function renamed(when: OpensWhen | null, { modules, items }: CopyIds): OpensWhen | null {
  const conditions = (when?.conditions ?? []).flatMap((condition): OpeningCondition[] => {
    const isLesson = 'lesson' in condition;
    const id = isLesson ? items.get(condition.lesson) : modules.get(condition.module);
    if (!id) {
      return [];
    }
    return [isLesson ? { ...condition, lesson: id } : { module: id }];
  });
  return when && conditions.length > 0 ? { ...when, conditions } : null;
}

async function addModules(
  tx: Transaction,
  rows: Awaited<ReturnType<typeof modulesIn>>,
  courseId: string,
  ids: CopyIds,
): Promise<void> {
  if (rows.length > 0) {
    await tx.insert(courseModules).values(
      rows.map(({ createdAt: _createdAt, updatedAt: _updatedAt, ...module }) => ({
        ...module,
        id: ids.modules.get(module.id),
        courseId,
        opensWhen: renamed(module.opensWhen, ids),
      })),
    );
  }
}

/** Each page is copied, as writing on in one course must not change the other. */
async function withOwnPages(tx: Transaction, items: readonly ItemRow[]): Promise<NewItem[]> {
  const written = items.flatMap(({ id, pageId }) => (pageId ? [{ id, pageId }] : []));
  const copies = await copyPages(
    tx,
    written.map(({ pageId }) => pageId),
  );
  // By item: two of them can have one page.
  const copyFor = new Map(written.map(({ id }, at) => [id, copies[at]]));
  return items.map((item) => ({ ...item, pageId: copyFor.get(item.id) ?? null }));
}

/** The dates to come of its classroom sessions. Who signed up for them stays with the course. */
async function copyDates(
  tx: Transaction,
  organisationId: string,
  items: readonly ItemRow[],
  ids: ReadonlyMap<string, string>,
): Promise<void> {
  const sessions = items.filter(({ kind }) => kind === 'session').map(({ id }) => id);
  if (sessions.length > 0) {
    const dates = await comingDatesOf(tx, sessions);
    await addDates(
      tx,
      organisationId,
      dates.map((date) => ({ ...date, itemId: ids.get(date.itemId) ?? '' })),
    );
  }
}

/** How groups do a lesson, for the sets of the course it goes to. Without its set it says nothing. */
function groupsThere({ groupMode, groupSetId }: ItemRow, sets: CopiedSets) {
  const set = sets.get(groupSetId ?? '');
  return set === undefined ? { groupMode: null, groupSetId: null } : { groupMode, groupSetId: set };
}

/** Copies these lessons into a course. `moduleId` and `position` say where each of them goes, and
 * `sets` which sets of groups came along. */
export async function copyItems(
  tx: Transaction,
  { id: courseId, organisationId }: Pick<CourseRow, 'id' | 'organisationId'>,
  items: readonly ItemToCopy[],
  copies: CopyIds,
  sets: CopiedSets = new Map(),
): Promise<CopiedItems> {
  const ids = copies.items;
  if (items.length > 0) {
    const rows = await withOwnPages(
      tx,
      items.map(({ skillIds: _skills, ...item }) => ({ ...item, ...groupsThere(item, sets) })),
    );
    await tx.insert(courseItems).values(
      rows.map((item) => ({
        ...item,
        id: ids.get(item.id ?? ''),
        courseId,
        opensWhen: renamed(item.opensWhen ?? null, copies),
      })),
    );
    await addCourseSkills(
      tx,
      organisationId,
      items.map((item) => ({ ...item, id: ids.get(item.id) ?? '' })),
    );
    await copyDates(tx, organisationId, items, ids);
  }
  return new Map(items.map(({ id, kind }) => [id, { id: ids.get(id) ?? '', kind }]));
}

/** Copies the modules of a course and what is in them now, without what was taken out. */
export async function copyModules(
  tx: Transaction,
  from: string,
  course: CourseRow,
  sets: CopiedSets,
): Promise<CopiedItems> {
  const modules = await modulesIn(tx, from);
  const items = await itemsIn(tx, from, true);
  const ids = { modules: newIds(modules), items: newIds(items) };
  await addModules(tx, modules, course.id, ids);
  return copyItems(
    tx,
    course,
    items.map(({ createdAt: _createdAt, updatedAt: _updatedAt, ...item }) => ({
      ...item,
      moduleId: ids.modules.get(item.moduleId ?? '') ?? null,
    })),
    ids,
    sets,
  );
}
