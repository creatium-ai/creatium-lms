import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { lockFollowers } from './followers.js';
import { notDeletedIn } from './not-deleted.js';
import { rowsOf } from './raw.js';

export interface CourseKey {
  courseId: string;
  organisationId: string;
}

/** `places`: how many people can have the course at a time. Null: no limit. */
export interface JoinRules {
  askFirst: boolean;
  places: number | null;
}

export type WayIn = 'join' | 'ask' | 'waitlist';

export const isFull = ({ places }: JoinRules, taken: number): boolean =>
  places !== null && taken >= places;

/** What somebody who wants the course can do now. The one place that decides it. */
export function wayIn(rules: JoinRules, taken: number): WayIn {
  if (rules.askFirst) {
    return 'ask';
  }
  return isFull(rules, taken) ? 'waitlist' : 'join';
}

/** Who has the course now. Somebody who was removed, deactivated or whose access ended has not. */
export const placesTaken = (courseId: SQL): SQL => sql`(select count(*)::int from enrolments held
  join users holder on holder.id=held.user_id and holder.status<>'deactivated'
  where held.course_id=${courseId} and held.removed_at is null and ${stillOpen(sql`held`)})`;

/**
 * Everything that gives or takes a place, or answers a request, holds the course first and then
 * the company, as an upload does. Before both comes the lock of the rules, when one of them gives
 * another course to whoever is in this one. Null when there is no such course, or the company closed.
 */
export async function holdCourse(
  tx: Transaction,
  { courseId, organisationId }: CourseKey,
): Promise<{ title: string } | null> {
  await lockFollowers(tx, { courseId, organisationId });
  const [course] = await rowsOf<{ title: string }>(
    tx,
    sql`select c.title from courses c where c.id=${courseId}
      and c.organisation_id=${organisationId} and ${notDeletedIn('c')} for no key update`,
  );
  return course && (await isHeldOpen(tx, organisationId)) ? course : null;
}

export interface JoinRulesNow extends JoinRules {
  /** Whether people can enroll themselves, with or without a code. Without that the rules do nothing. */
  offered: boolean;
  taken: number;
}

export async function readJoinRules(db: Database, key: CourseKey): Promise<JoinRulesNow | null> {
  const [row] = await rowsOf<JoinRulesNow>(
    db,
    sql`select coalesce(s.enabled or s.join_code is not null,false) as offered,
       coalesce(s.ask_first,false) as "askFirst",
      s.places, ${placesTaken(sql`c.id`)} as taken
    from courses c
    left join course_catalog_settings s on s.course_id=c.id and s.organisation_id=c.organisation_id
    where c.id=${key.courseId} and c.organisation_id=${key.organisationId}
    and ${notDeletedIn('c')} and ${openOrganisation(sql`c.organisation_id`)}`,
  );
  return row ?? null;
}
