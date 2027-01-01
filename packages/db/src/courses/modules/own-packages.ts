import { and, desc, eq, inArray, isNull, notInArray, or } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courseItems, scormPackages } from '../../schema.js';
import { ruleOfPackage } from '../scorm/rule.js';
import { type PlacedItem } from './plan.js';
import { canComeBack } from './removed.js';

// Only new collisions matter. An unrelated edit must still work in a legacy course.
function collides(
  rows: { id: string; storagePrefix: string; lessonOrder: { identifier: string } | null }[],
  starting: Set<string>,
) {
  const seen = new Map<string, string>();
  for (const { id, storagePrefix, lessonOrder } of rows) {
    if (!lessonOrder) {
      continue;
    }
    const key = JSON.stringify([storagePrefix, lessonOrder.identifier]);
    const previous = seen.get(key);
    if (previous && (starting.has(previous) || starting.has(id))) {
      return true;
    }
    seen.set(key, id);
  }
  return false;
}

type Playing = Pick<PlacedItem, 'id' | 'kind'> & Partial<Pick<PlacedItem, 'completionRule'>>;

/**
 * Whether each item that starts to play SCORM has a package: a save never brings one. One that
 * played it before stays as it is, also a course's from before modules, whose package is not on an
 * item yet. One that starts to is done the way its package says.
 */
export async function packageRefusal(
  tx: Transaction,
  courseId: string,
  { added, changed }: Record<'added' | 'changed', readonly Playing[]>,
  playedBefore: (id: string) => boolean,
) {
  const items = [...added, ...changed].filter(
    ({ id, kind }) => kind === 'scorm' && !playedBefore(id),
  );
  const ids = items.map(({ id }) => id);
  if (ids.length === 0) {
    return;
  }
  // A link can become a SCORM page again. Check the versions that would play after
  // this save, including lessons still reserved for restoration.
  const leaving = changed.filter(({ kind }) => kind !== 'scorm').map(({ id }) => id);
  const { id, kind, removedAt } = courseItems;
  const { itemId, version, scormVersion, storagePrefix, lessonOrder } = scormPackages;
  const rows = await tx
    .selectDistinctOn([id], { id, scormVersion, storagePrefix, lessonOrder })
    .from(courseItems)
    .innerJoin(scormPackages, eq(itemId, id))
    .where(
      and(
        eq(courseItems.courseId, courseId),
        or(isNull(removedAt), canComeBack),
        or(inArray(id, ids), and(eq(kind, 'scorm'), notInArray(id, leaving))),
      ),
    )
    .orderBy(id, desc(version));
  const starting = new Set(ids);
  if (rows.filter((row) => starting.has(row.id)).length !== ids.length) {
    return 'no_package' as const;
  }
  const versions = new Map(rows.map((row) => [row.id, row.scormVersion]));
  for (const item of items) {
    item.completionRule = ruleOfPackage(versions.get(item.id));
  }
  return collides(rows, starting) ? ('ordered_package_already_in_course' as const) : undefined;
}
