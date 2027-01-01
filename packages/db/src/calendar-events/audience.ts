import { and, eq, inArray } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { calendarEventAudience, courses, groups, orgUnits } from '../schema.js';
import { type CalendarEventRow, type EventAudience } from './types.js';

const KEY_SHARE = 'key share';

/** Whether all it names is in the company. What is found cannot be deleted before the change ends. */
export async function holdAudience(
  tx: Transaction,
  organisationId: string,
  audience: EventAudience,
): Promise<boolean> {
  if (audience.kind === 'everyone') {
    return true;
  }
  if (audience.kind === 'course') {
    const found = await tx
      .select({ id: courses.id })
      .from(courses)
      .where(
        and(
          eq(courses.id, audience.courseId),
          eq(courses.organisationId, organisationId),
          notDeleted,
        ),
      )
      .for(KEY_SHARE);
    return found.length === 1;
  }
  const { groupIds, unitIds } = audience;
  const foundGroups = await tx
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.organisationId, organisationId), inArray(groups.id, groupIds)))
    .for(KEY_SHARE);
  const foundUnits = await tx
    .select({ id: orgUnits.id })
    .from(orgUnits)
    .where(and(eq(orgUnits.organisationId, organisationId), inArray(orgUnits.id, unitIds)))
    .for(KEY_SHARE);
  return foundGroups.length === groupIds.length && foundUnits.length === unitIds.length;
}

/** The groups and teams of an event, in place of those it had. */
export async function keepAudience(
  tx: Transaction,
  organisationId: string,
  eventId: string,
  audience: EventAudience,
): Promise<void> {
  const a = calendarEventAudience;
  await tx.delete(a).where(and(eq(a.eventId, eventId), eq(a.organisationId, organisationId)));
  if (audience.kind !== 'chosen') {
    return;
  }
  const of = { organisationId, eventId };
  await tx
    .insert(a)
    .values([
      ...audience.groupIds.map((groupId) => ({ ...of, groupId })),
      ...audience.unitIds.map((orgUnitId) => ({ ...of, orgUnitId })),
    ]);
}

const sorted = (ids: readonly string[]): string => [...ids].sort().join();

/** Who an event is for, in one form, whichever way it came. */
export function audienceKey(audience: EventAudience | CalendarEventRow['audience']): string {
  if (audience.kind === 'everyone') {
    return audience.kind;
  }
  if (audience.kind === 'course') {
    return 'course' in audience ? audience.course.id : audience.courseId;
  }
  const [groupIds, unitIds] =
    'groups' in audience
      ? [audience.groups.map(({ id }) => id), audience.units.map(({ id }) => id)]
      : [audience.groupIds, audience.unitIds];
  return `${sorted(groupIds)};${sorted(unitIds)}`;
}
