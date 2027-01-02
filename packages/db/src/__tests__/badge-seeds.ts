import { badgeAwards, badgeGoals, badges, type users } from '../schema.js';
import { type TestDb } from './test-db.js';

type Given = Partial<typeof badges.$inferInsert> & {
  /** Everybody who has it, given by hand. */
  heldBy?: (typeof users.$inferSelect)['id'][];
  courseId?: string;
  pathId?: string;
};

/** A badge, what gives it, and who has it. */
export async function seedBadge(
  db: TestDb,
  organisationId: string,
  { heldBy = [], courseId, pathId, ...more }: Given = {},
): Promise<string> {
  const words = { name: 'First aid', about: 'Finished the first aid training.' };
  const [{ id: badgeId }] = await db
    .insert(badges)
    .values({ organisationId, ...words, shape: 'shield', ...more })
    .returning();
  if (courseId || pathId) {
    await db.insert(badgeGoals).values({ badgeId, organisationId, courseId, pathId });
  }
  if (heldBy.length > 0) {
    const given = heldBy.map((userId) => ({ organisationId, badgeId, userId }));
    await db.insert(badgeAwards).values(given);
  }
  return badgeId;
}
