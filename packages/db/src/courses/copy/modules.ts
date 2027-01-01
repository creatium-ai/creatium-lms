import { randomUUID } from 'node:crypto';
import { addCourseSkills } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import { copyPages } from '../../lesson-pages/copy.js';
import { courseItems, courseModules } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { type OpeningCondition, type OpensWhen } from '../items/opens-when.js';
import { itemsIn, modulesIn } from './contents.js';

type ItemRow = typeof courseItems.$inferSelect;
type NewItem = typeof courseItems.$inferInsert;

/** The kind and the new id of each item, by the id of the one it was copied from. */
export type CopiedItems = ReadonlyMap<string, Pick<ItemRow, 'id' | 'kind'>>;

const newIds = (rows: readonly { id: string }[]): Ids =>
  new Map(rows.map(({ id }) => [id, randomUUID()]));

type Ids = ReadonlyMap<string, string>;

/** The same conditions on the copies. What was taken out was not copied, so it is not named. */
function renamed(when: OpensWhen | null, modules: Ids, items: Ids): OpensWhen | null {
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
  [ids, items]: readonly [Ids, Ids],
): Promise<void> {
  if (rows.length > 0) {
    await tx.insert(courseModules).values(
      rows.map(({ createdAt: _createdAt, updatedAt: _updatedAt, ...module }) => ({
        ...module,
        id: ids.get(module.id),
        courseId,
        opensWhen: renamed(module.opensWhen, ids, items),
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
  return items.map(({ createdAt: _createdAt, updatedAt: _updatedAt, ...item }) => ({
    ...item,
    pageId: copyFor.get(item.id) ?? null,
  }));
}

/** Copies the modules of a course and what is in them now, without what was taken out. */
export async function copyModules(
  tx: Transaction,
  from: string,
  { id: courseId, organisationId }: CourseRow,
): Promise<CopiedItems> {
  const parts = await modulesIn(tx, from);
  const items = await itemsIn(tx, from, true);
  const [modules, ids] = [newIds(parts), newIds(items)];
  await addModules(tx, parts, courseId, [modules, ids]);
  if (items.length > 0) {
    const rows = await withOwnPages(
      tx,
      items.map(({ skillIds: _skills, ...item }) => item),
    );
    await tx.insert(courseItems).values(
      rows.map((item) => ({
        ...item,
        id: ids.get(item.id ?? ''),
        courseId,
        moduleId: modules.get(item.moduleId ?? ''),
        opensWhen: renamed(item.opensWhen ?? null, modules, ids),
      })),
    );
    await addCourseSkills(
      tx,
      organisationId,
      items.map((item) => ({ ...item, id: ids.get(item.id) ?? '' })),
    );
  }
  return new Map(items.map(({ id, kind }) => [id, { id: ids.get(id) ?? '', kind }]));
}
