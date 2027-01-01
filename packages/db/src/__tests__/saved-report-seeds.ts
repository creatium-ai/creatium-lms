import { savedReports } from '../schema.js';
import { type TestDb } from './test-db.js';

/** A report of who is late, about everyone its reader may see. */
export async function seedSavedReport(
  db: TestDb,
  organisationId: string,
  ownerId: string,
  given: Partial<typeof savedReports.$inferInsert> = {},
): Promise<string> {
  const [{ id }] = await db
    .insert(savedReports)
    .values({
      organisationId,
      ownerId,
      name: 'Who is late',
      status: 'late',
      fields: ['name', 'course', 'overdue'],
      ...given,
    })
    .returning();
  return id;
}
