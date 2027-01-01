import { calendarEventAudience, calendarEvents } from '../schema.js';
import { type TestDb } from './test-db.js';

const HOUR = 60 * 60 * 1000;

type Given = Partial<typeof calendarEvents.$inferInsert> & {
  groupIds?: string[];
  unitIds?: string[];
};

/** An event tomorrow. For everybody, unless groups, teams or a course are given. */
export async function seedCalendarEvent(
  db: TestDb,
  organisationId: string,
  { groupIds = [], unitIds = [], ...given }: Given = {},
): Promise<string> {
  const startsAt = given.startsAt ?? new Date(Date.now() + 24 * HOUR);
  const chosen = groupIds.length + unitIds.length > 0 ? 'chosen' : 'everyone';
  const [{ id: eventId }] = await db
    .insert(calendarEvents)
    .values({
      organisationId,
      title: 'Town hall',
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR),
      timeZone: 'UTC',
      audience: given.courseId ? 'course' : chosen,
      ...given,
    })
    .returning();
  const of = { organisationId, eventId };
  const rows = [
    ...groupIds.map((groupId) => ({ ...of, groupId })),
    ...unitIds.map((orgUnitId) => ({ ...of, orgUnitId })),
  ];
  if (rows.length > 0) {
    await db.insert(calendarEventAudience).values(rows);
  }
  return eventId;
}
