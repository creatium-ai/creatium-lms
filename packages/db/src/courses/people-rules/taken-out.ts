import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { bothRules } from './both.js';

const { courseItems, courseModules } = schema;

export interface KeptRule {
  itemId: string;
  keep: Pick<typeof courseItems.$inferInsert, 'opensFor' | 'hidden'>;
}

/**
 * What these lessons keep of the rule of their module when they are taken out, as they can come back
 * in another one. Where the two rules do not fit in one, the lesson is hidden until an author says
 * who it is for. To be read before the modules are written.
 */
export async function rulesToKeep(
  tx: Transaction,
  courseId: string,
  itemIds: readonly string[],
): Promise<KeptRule[]> {
  if (itemIds.length === 0) {
    return [];
  }
  const { id, opensFor } = courseItems;
  const rows = await tx
    .select({ itemId: id, own: opensFor, ofModule: courseModules.opensFor })
    .from(courseItems)
    .innerJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .where(
      and(
        eq(courseItems.courseId, courseId),
        inArray(id, [...itemIds]),
        isNotNull(courseModules.opensFor),
      ),
    );
  return rows.map(({ itemId, own, ofModule }) => {
    const both = bothRules(own, ofModule);
    return { itemId, keep: both ? { opensFor: both } : { hidden: true } };
  });
}

export async function keepRules(tx: Transaction, kept: readonly KeptRule[]): Promise<void> {
  for (const { itemId, keep } of kept) {
    await tx.update(courseItems).set(keep).where(eq(courseItems.id, itemId));
  }
}
