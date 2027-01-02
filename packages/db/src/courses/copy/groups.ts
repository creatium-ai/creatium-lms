import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courseGroups, courseGroupSetGroups, courseGroupSets } from '../../schema.js';
import { type CourseRow } from '../content-values.js';

/** The new id of each set of groups, by the id of the one it was copied from. */
export type CopiedSets = ReadonlyMap<string, string>;

type Place = Pick<typeof courseGroups.$inferInsert, 'courseId' | 'organisationId'>;

/** The same groups or sets by name, and their new ids. */
async function copyNames(
  tx: Transaction,
  table: typeof courseGroups | typeof courseGroupSets,
  from: string,
  place: Place,
): Promise<ReadonlyMap<string, string>> {
  const rows = await tx
    .select({ id: table.id, name: table.name })
    .from(table)
    .where(eq(table.courseId, from));
  const ids = new Map(rows.map(({ id }) => [id, randomUUID()]));
  if (rows.length > 0) {
    await tx
      .insert(table)
      .values(rows.map(({ id, name }) => ({ id: ids.get(id), name, ...place })));
  }
  return ids;
}

/**
 * The names of its groups, so they can be filled again, and the sets of them, so a lesson that each
 * group does by itself stays one. Nobody in them comes along.
 */
export async function copyGroups(
  tx: Transaction,
  from: CourseRow,
  to: CourseRow,
): Promise<CopiedSets> {
  const place = { courseId: to.id, organisationId: to.organisationId };
  const groups = await copyNames(tx, courseGroups, from.id, place);
  const sets = await copyNames(tx, courseGroupSets, from.id, place);
  const inSets = await tx
    .select({ setId: courseGroupSetGroups.setId, groupId: courseGroupSetGroups.groupId })
    .from(courseGroupSetGroups)
    .where(eq(courseGroupSetGroups.courseId, from.id));
  const copied = inSets.map(({ setId, groupId }) => ({
    setId: sets.get(setId) ?? '',
    groupId: groups.get(groupId) ?? '',
    ...place,
  }));
  if (copied.length > 0) {
    await tx.insert(courseGroupSetGroups).values(copied);
  }
  return sets;
}
