import { reportSchedules, savedReports } from '../schema.js';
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

/** Somebody gets a report by email. It is due at once unless said. */
export const seedReportEmail = (
  db: TestDb,
  given: Omit<typeof reportSchedules.$inferInsert, 'every' | 'nextAt'> & {
    every?: 'week' | 'month';
    nextAt?: Date;
  },
) =>
  db
    .insert(reportSchedules)
    .values({ every: 'week', nextAt: new Date(Date.now() - 1000), ...given });
