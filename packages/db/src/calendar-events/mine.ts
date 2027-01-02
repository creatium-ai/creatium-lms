import { and, asc, desc, eq, or, sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { type Learner } from '../courses/my-course.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { calendarEvents } from '../schema.js';
import { type Database } from '../sign-in.js';
import { notOver, WORDS } from './read.js';
import { type MyEventRow } from './types.js';

const e = calendarEvents;

/** In one of the groups of an event, or in one of its teams or divisions or anything below them. */
const isChosen = (userId: string): SQL => sql`exists (
  select 1 from calendar_event_audience a
  where a.event_id = ${e.id} and a.organisation_id = ${e.organisationId} and (
    exists (select 1 from group_members m where m.group_id = a.group_id
      and m.organisation_id = a.organisation_id and m.user_id = ${userId})
    or exists (select 1 from org_unit_members m
      join org_unit_ancestors up on up.descendant_id = m.org_unit_id
      where up.ancestor_id = a.org_unit_id
        and m.organisation_id = a.organisation_id and m.user_id = ${userId})))`;

/** In the course of an event, while they can open it. */
const isInCourse = (userId: string): SQL => sql`exists (
  select 1 from enrolments e join courses c on c.id = e.course_id
  where e.course_id = ${e.courseId} and e.organisation_id = ${e.organisationId}
    and e.user_id = ${userId} and e.removed_at is null and ${stillOpen()}
    and c.published and ${notDeletedIn('c')})`;

const isFor = ({ organisationId, userId }: Learner): SQL | undefined =>
  and(
    eq(e.organisationId, organisationId),
    or(
      eq(e.audience, 'everyone'),
      and(eq(e.audience, 'chosen'), isChosen(userId)),
      and(eq(e.audience, 'course'), isInCourse(userId)),
    ),
  );

/** The events for a person that are not over, the next one first. */
export const myComingEvents = (db: Database, learner: Learner): Promise<MyEventRow[]> =>
  db
    .select(WORDS)
    .from(e)
    .where(and(isFor(learner), notOver))
    .orderBy(asc(e.startsAt), asc(e.id));

const KEPT = '90 days';
const MOST = 1000;

/**
 * What their own calendar app is told. An event that is over stays for a while: an app takes away
 * what is no longer named.
 */
export const eventsForCalendar = (db: Database, learner: Learner): Promise<MyEventRow[]> =>
  db
    .select(WORDS)
    .from(e)
    .where(and(isFor(learner), sql`${e.endsAt} > now() - ${KEPT}::interval`))
    .orderBy(desc(e.startsAt), desc(e.id))
    .limit(MOST);
