import { sql } from 'drizzle-orm';
import { FIRST, LAST } from '../../sample-data/people.js';
import { type Section } from './section.js';
import { between, chance, days, idOf, oneOf, upTo, whole, word } from './values.js';

const g = sql`g`;
const OLDEST_DAYS = 1000;

// In a hundred people 88 are active, 5 are invited and 7 have left.
const people: Section = {
  name: 'people',
  write: ({ company, org, today }) => sql`
    insert into users (id, organisation_id, external_id, email, display_name, status,
      deactivated_at, created_at, updated_at)
    select ${idOf(company, 'person', g)}, ${org},
      case when p.status <> 'invited' then ${word(`${company.key}-subject-`)} || g end,
      'person.' || g || '@example.com',
      case when not ${chance('nameless', g, 2)} then p.name end, p.status,
      case when p.status = 'deactivated' then ${between(sql`p.added`, today, 'left', g)} end,
      p.added, p.added
    from (select g, ${oneOf(FIRST, g)} || ' ' || ${oneOf(LAST, g)} || ' ' || g as name,
        case when g <= ${whole(ROLE_HOLDERS)} then 'active' when g % 20 = 7 then 'invited'
          when g % 14 = 9 then 'deactivated' else 'active' end as status,
        ${between(sql`${today} - ${days(OLDEST_DAYS)}`, sql`${today} - ${days(1)}`, 'added', g)} as added
      from ${upTo(company.people)}) p
    order by p.added`,
};

/** The first people hold the roles over the whole company, so they are never one who left. */
const ROLE_HOLDERS = 50;

const roles: Section = {
  name: 'roles',
  write: ({ company, org }) => sql`
    insert into role_assignments (organisation_id, user_id, role)
    select ${org}, ${idOf(company, 'person', g)},
      case when g = 1 then 'it_admin' when g <= 6 then 'admin' when g <= 45 then 'author'
        else 'manager' end
    from ${upTo(ROLE_HOLDERS)}`,
};

export const PEOPLE: readonly Section[] = [people, roles];
