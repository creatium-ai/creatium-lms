import { randomUUID } from 'node:crypto';
import { addCourseSkills } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import { copyPages } from '../../lesson-pages/copy.js';
import { courseItems, courseModules } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { addDates, comingDatesOf } from '../sessions/copy.js';
import { itemsIn, modulesIn } from './contents.js';

type ItemRow = typeof courseItems.$inferSelect;
type NewItem = typeof courseItems.$inferInsert;

/** The kind and the new id of each item, by the id of the one it was copied from. */
export type CopiedItems = ReadonlyMap<string, Pick<ItemRow, 'id' | 'kind'>>;

const newIds = (rows: readonly { id: string }[]): ReadonlyMap<string, string> =>
  new Map(rows.map(({ id }) => [id, randomUUID()]));

async function addModules(
  tx: Transaction,
  from: string,
  courseId: string,
): Promise<ReadonlyMap<string, string>> {
  const rows = await modulesIn(tx, from);
  const ids = newIds(rows);
  if (rows.length > 0) {
    await tx.insert(courseModules).values(
      rows.map(({ id, organisationId, title, hidden, position }) => ({
        id: ids.get(id),
        organisationId,
        courseId,
        title,
        hidden,
        position,
      })),
    );
  }
  return ids;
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

/** Copies the modules of a course and what is in them now, without what was taken out. */
export async function copyModules(
  tx: Transaction,
  from: string,
  { id: courseId, organisationId }: CourseRow,
): Promise<CopiedItems> {
  const modules = await addModules(tx, from, courseId);
  const items = await itemsIn(tx, from, true);
  const ids = newIds(items);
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
