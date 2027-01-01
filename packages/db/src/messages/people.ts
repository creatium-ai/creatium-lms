import { sql, type SQL } from 'drizzle-orm';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import { hasText } from '../search-text.js';
import { type Database } from '../sign-in.js';
import { shownName, type Me } from './names.js';
import {
  canGetFrom,
  type CourseRoles,
  hasCourse,
  manages,
  mayWriteTo,
  runsCourse,
} from './reach.js';

/** The most people shown at once. Typing a name finds the others of the same place. */
const SHOWN = 50;

export interface MessagePlaces {
  courses: { id: string; title: string }[];
  /** There is somebody in a team I am in, or manage. */
  team: boolean;
}
export interface MessagePerson {
  id: string;
  name: string | null;
  /** Why they stand first: they run the course, or manage my team. */
  leads: boolean;
}

const personOf = (me: Me): SQL => sql`${me.id}::uuid`;
const ofTeam = (me: Me): SQL =>
  sql`(${manages(me.organisationId, personOf(me), sql`u.id`)}
    or ${manages(me.organisationId, sql`u.id`, personOf(me))})`;

/** Where I can look for somebody. There is no list of the whole company. */
export async function messagePlaces(db: Database, me: Me): Promise<MessagePlaces> {
  const [places] = await rowsOf<MessagePlaces>(
    db,
    sql`select (select coalesce(jsonb_agg(jsonb_build_object('id', dc.id, 'title', dc.title)
          order by lower(dc.title), dc.id), '[]'::jsonb)
        from courses dc where dc.organisation_id = ${me.organisationId} and ${notDeletedIn('dc')}
          and ${hasCourse(me.organisationId, personOf(me), sql`dc.id`)}) as courses,
      exists (select 1 from users u where ${canGetFrom(me)} and ${ofTeam(me)}) as team`,
  );
  return places;
}

async function hasPlace(db: Database, me: Me, courseId: string): Promise<boolean> {
  const [found] = await rowsOf<{ has: boolean }>(
    db,
    sql`select ${hasCourse(me.organisationId, personOf(me), sql`${courseId}::uuid`)} as has`,
  );
  return found.has;
}

export interface PeopleAsked {
  /** Left out: my manager, and the people of the teams I manage. */
  courseId?: string;
  search?: string;
}

/**
 * The people of one of my courses, or of my team, that I can write to. Whoever turned messages off
 * or is blocked is left out without a word. Undefined when it is not my course.
 */
export async function messagePeople(
  db: Database,
  me: Me,
  roles: CourseRoles,
  { courseId, search }: PeopleAsked,
): Promise<{ people: MessagePerson[]; more: boolean } | undefined> {
  if (courseId !== undefined && !(await hasPlace(db, me, courseId))) {
    return undefined;
  }
  const course = sql`${courseId ?? null}::uuid`;
  const leads = courseId
    ? runsCourse(me.organisationId, sql`u.id`, { course, roles })
    : manages(me.organisationId, sql`u.id`, personOf(me));
  const here = courseId
    ? sql`(${hasCourse(me.organisationId, sql`u.id`, course)} or ${leads})`
    : ofTeam(me);
  const named = search
    ? sql`and ${hasText(sql`u.display_name`, search)}
    and position('@' in u.display_name) = 0`
    : sql``;
  const found = await rowsOf<MessagePerson>(
    db,
    sql`select * from (select u.id, ${shownName(sql`u`)} as name, ${leads} as leads
        from users u where ${canGetFrom(me)} and ${here} ${named}) one
      order by leads desc, lower(name) nulls last, id limit ${SHOWN + 1}`,
  );
  return { people: found.slice(0, SHOWN), more: found.length > SHOWN };
}

/** Somebody I may write to, and what we already wrote. Undefined for anybody else. */
export async function messagePerson(
  db: Database,
  me: Me,
  roles: CourseRoles,
  personId: string,
): Promise<{ id: string; name: string | null; conversationId: string | null } | undefined> {
  const [person] = await rowsOf<{ id: string; name: string | null; conversationId: string | null }>(
    db,
    sql`select u.id, ${shownName(sql`u`)} as name, (select m.id from message_conversations m
        where m.organisation_id = ${me.organisationId}
          and m.first_user_id = least(${personOf(me)}, u.id)
          and m.second_user_id = greatest(${personOf(me)}, u.id)) as "conversationId"
      from users u where u.id = ${personId} and ${mayWriteTo(me, roles)}`,
  );
  return person as typeof person | undefined;
}
