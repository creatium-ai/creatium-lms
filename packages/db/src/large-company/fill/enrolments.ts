import { sql, type SQL } from 'drizzle-orm';
import { type Company } from '../size.js';
import { type Section } from './section.js';
import { between, chance, days, idOf, share, upTo, whole } from './values.js';

const offer = sql`g || '.' || nth`;

/** One person in a hundred was offered this many times more: years of courses in one list. */
const BUSY_TIMES = 5;

// The square makes the first courses far more popular than the last, as a few are for everyone.
const offered = (company: Company): SQL => sql`
  select g, nth, (1 + floor(${whole(company.courses)} * ${share('course', offer)} ^ 2))::int as course
  from ${upTo(company.people)} cross join lateral generate_series(1, ${whole(company.coursesOffered)}
    * case when g % 100 = 50 then ${whole(BUSY_TIMES)} else 1 end) nth`;

// Written in the order they were given, so that those of one person or course lie far apart.
const byHand: Section = {
  name: 'enrolments',
  write: ({ company, org, today }) => sql`
    insert into enrolments (organisation_id, user_id, course_id, created_at, removed_at, due_at,
      ends_at)
    select ${org}, e.person, ${idOf(company, 'course', sql`e.course`)}, e.given,
      case when ${chance('removed', offer, 4)} then ${between(sql`e.given`, today, 'taken', offer)} end,
      case when ${chance('due', offer, 15)} then e.given + ${days(60)} end,
      case when ${chance('ends', offer, 2)} then e.given + ${days(365)} end
    from (
      select distinct on (o.g, o.course) o.g, o.nth, o.course, u.id as person,
        ${between(sql`u.created_at`, today, 'given', offer)} as given
      from (${offered(company)}) o
      join users u on u.id = ${idOf(company, 'person', sql`o.g`)}
      order by o.g, o.course, o.nth) e
    order by e.given`,
};

export const ENROLMENTS: readonly Section[] = [byHand];
