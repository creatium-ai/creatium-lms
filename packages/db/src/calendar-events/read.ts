import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { calendarEvents, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CalendarEventRow, type EventScope } from './types.js';

const e = calendarEvents;

/**
 * Whether an event goes on or is still to come. Its last day ends in UTC, which is hours before it
 * ends for people further west, so a whole day stays until it is over for everyone.
 */
export const notOver: SQL = sql`${e.endsAt} + case when ${e.allDay}
  then interval '12 hours' else interval '0' end > now()`;

const namesOf = (table: 'groups' | 'org_units', key: 'group_id' | 'org_unit_id') => sql<
  { id: string; name: string }[]
>`(select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name)
      order by lower(n.name), n.id), '[]'::jsonb)
    from calendar_event_audience a
    join ${sql.raw(table)} n on n.id = a.${sql.raw(key)} and n.organisation_id = a.organisation_id
    where a.event_id = ${e.id} and a.organisation_id = ${e.organisationId})`;

export const WORDS = {
  id: e.id,
  title: e.title,
  allDay: e.allDay,
  startsAt: e.startsAt,
  endsAt: e.endsAt,
  place: e.place,
  link: e.link,
  note: e.note,
  revision: e.revision,
};

const selectEvents = (db: Database | Transaction, scope: EventScope, only?: SQL) =>
  db
    .select({
      ...WORDS,
      timeZone: e.timeZone,
      kind: e.audience,
      courseId: courses.id,
      courseTitle: courses.title,
      groups: namesOf('groups', 'group_id'),
      units: namesOf('org_units', 'org_unit_id'),
    })
    .from(e)
    .leftJoin(
      courses,
      and(eq(courses.id, e.courseId), eq(courses.organisationId, e.organisationId)),
    )
    .where(
      and(
        eq(e.organisationId, scope.organisationId),
        scope.all ? undefined : eq(e.audience, 'course'),
        // With a deleted course it is away, and comes back when the course does. Others have none.
        notDeleted,
        only,
      ),
    );

type Selected = Awaited<ReturnType<typeof selectEvents>>[number];

function audienceOf({ kind, courseId, courseTitle, groups, units }: Selected) {
  if (kind === 'course') {
    return { kind, course: { id: courseId ?? '', name: courseTitle ?? '' } };
  }
  return kind === 'chosen' ? { kind, groups, units } : { kind };
}

function rowOf(row: Selected): CalendarEventRow {
  const { kind: _kind, courseId: _id, courseTitle: _title, groups: _g, units: _u, ...words } = row;
  return { ...words, audience: audienceOf(row) };
}

/** Those to come, the next one first, or the last `limit` that are over, the newest first. */
export async function listCalendarEvents(
  db: Database,
  scope: EventScope,
  { past, limit }: { past: boolean; limit: number },
): Promise<CalendarEventRow[]> {
  const order = past ? [desc(e.startsAt), desc(e.id)] : [asc(e.startsAt), asc(e.id)];
  const rows = await selectEvents(db, scope, past ? sql`not (${notOver})` : notOver)
    .orderBy(...order)
    .limit(limit);
  return rows.map(rowOf);
}

export async function findCalendarEvent(
  db: Database | Transaction,
  scope: EventScope,
  id: string,
): Promise<CalendarEventRow | undefined> {
  const [row] = await selectEvents(db, scope, eq(e.id, id));
  return row && rowOf(row);
}

/** How many of a company's events are not over, those of deleted courses among them. */
export const countComing = (tx: Database | Transaction, organisationId: string): Promise<number> =>
  tx.$count(e, and(eq(e.organisationId, organisationId), notOver));
