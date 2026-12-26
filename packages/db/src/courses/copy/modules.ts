import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { copyPage } from '../../lesson-pages/copy.js';
import { courseItems, courseModules } from '../../schema.js';
import { type CourseRow } from '../content-values.js';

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
  const rows = await tx.select().from(courseModules).where(eq(courseModules.courseId, from));
  const ids = newIds(rows);
  if (rows.length > 0) {
    await tx.insert(courseModules).values(
      rows.map(({ id, organisationId, title, position }) => ({
        id: ids.get(id),
        organisationId,
        courseId,
        title,
        position,
      })),
    );
  }
  return ids;
}

/** Each page is copied, as writing on in one course must not change the other. */
async function withOwnPages(tx: Transaction, items: readonly ItemRow[]): Promise<NewItem[]> {
  const done: NewItem[] = [];
  for (const { createdAt: _createdAt, updatedAt: _updatedAt, ...item } of items) {
    done.push({ ...item, pageId: item.pageId && (await copyPage(tx, item.pageId)) });
  }
  return done;
}

/** Copies the modules of a course and what is in them now, without what was taken out. */
export async function copyModules(
  tx: Transaction,
  from: string,
  { id: courseId }: CourseRow,
): Promise<CopiedItems> {
  const modules = await addModules(tx, from, courseId);
  const items = await tx
    .select()
    .from(courseItems)
    .where(and(eq(courseItems.courseId, from), isNull(courseItems.removedAt)))
    .orderBy(asc(courseItems.position));
  const ids = newIds(items);
  if (items.length > 0) {
    const rows = await withOwnPages(tx, items);
    await tx.insert(courseItems).values(
      rows.map((item) => ({
        ...item,
        id: ids.get(item.id ?? ''),
        courseId,
        moduleId: modules.get(item.moduleId ?? ''),
      })),
    );
  }
  return new Map(items.map(({ id, kind }) => [id, { id: ids.get(id) ?? '', kind }]));
}
