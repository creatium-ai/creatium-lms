import { and, eq, inArray } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { calendarEventAudience, courses, groups, orgUnits } from '../schema.js';
import { type Database } from '../sign-in.js';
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

// Below the most values that one statement of Postgres can have.
const AT_ONCE = 1000;

/** The groups and teams of new events, which all have the same. */
export async function addAudience(
  tx: Transaction,
  organisationId: string,
  eventIds: readonly string[],
  audience: EventAudience,
): Promise<void> {
  if (audience.kind !== 'chosen') {
    return;
  }
  const rows = eventIds.flatMap((eventId) => [
    ...audience.groupIds.map((groupId) => ({ organisationId, eventId, groupId })),
    ...audience.unitIds.map((orgUnitId) => ({ organisationId, eventId, orgUnitId })),
  ]);
  for (let from = 0; from < rows.length; from += AT_ONCE) {
    await tx.insert(calendarEventAudience).values(rows.slice(from, from + AT_ONCE));
  }
}

/** Who these events are for, by their names. */
export async function audiencesOf(
  db: Database | Transaction,
  organisationId: string,
  events: readonly { id: string; audience: EventAudience['kind']; courseId: string | null }[],
): Promise<Map<string, EventAudience>> {
  const a = calendarEventAudience;
  const ids = events.map(({ id }) => id);
  const named = await db
    .select({ eventId: a.eventId, groupId: a.groupId, unitId: a.orgUnitId })
    .from(a)
    .where(and(eq(a.organisationId, organisationId), inArray(a.eventId, ids)));
  const found = new Map<string, EventAudience>();
  for (const { id, audience, courseId } of events) {
    found.set(id, courseId === null ? { kind: 'everyone' } : { kind: 'course', courseId });
    if (audience === 'chosen') {
      found.set(id, { kind: 'chosen', groupIds: [], unitIds: [] });
    }
  }
  for (const { eventId, groupId, unitId } of named) {
    const audience = found.get(eventId);
    if (audience?.kind === 'chosen') {
      audience.groupIds.push(...(groupId === null ? [] : [groupId]));
      audience.unitIds.push(...(unitId === null ? [] : [unitId]));
    }
  }
  return found;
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
  await addAudience(tx, organisationId, [eventId], audience);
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
