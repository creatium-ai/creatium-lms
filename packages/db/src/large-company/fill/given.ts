import { sql } from 'drizzle-orm';
import { type Section } from './section.js';
import { between, days, idOf, pick, share, upTo, whole } from './values.js';

const g = sql`g`;
const FOR_EVERYONE = 3;
const PATH_COURSES = 5;
/** Rules and paths were made in the last year or so. */
const GIVEN_DAYS = 400;

// The first courses are for everyone, and each division has one of its own.
const rules: Section = {
  name: 'enrolment rules',
  write: ({ company, org }) => sql`
    insert into enrolment_rules (organisation_id, course_id, kind, org_unit_id,
      include_descendants, due_days)
    select ${org}, ${idOf(company, 'course', g)}, 'organisation', null, false, 30
    from ${upTo(FOR_EVERYONE)}
    union all
    select ${org}, ${idOf(company, 'course', sql`g + ${whole(FOR_EVERYONE)}`)}, 'unit',
      ${idOf(company, 'division', g)}, true, 60
    from ${upTo(company.divisions)}`,
};

const rulesSince: Section = {
  name: 'days of the rules',
  write: ({ org, today }) => sql`
    update enrolment_rule_coverage c
    set since = ${today} - ${share('covered', sql`c.user_id`)} * ${days(GIVEN_DAYS)}
    where c.organisation_id = ${org}`,
};

const paths: Section = {
  name: 'learning paths',
  write: ({ company, org }) => sql`
    insert into learning_paths (id, organisation_id, title)
    select ${idOf(company, 'path', g)}, ${org}, 'Path ' || g from ${upTo(company.paths)}`,
};

const pathCourses: Section = {
  name: 'courses of paths',
  write: ({ company, org }) => sql`
    insert into learning_path_courses (organisation_id, path_id, course_id, position)
    select ${org}, ${idOf(company, 'path', g)},
      ${idOf(company, 'course', pick('path course', sql`g || '.' || place`, company.courses))}, place
    from ${upTo(company.paths)}, generate_series(0, ${whole(PATH_COURSES - 1)}) place
    on conflict do nothing`,
};

// The first path is for everyone, and the others are for a division or a group by turns.
const assignments: Section = {
  name: 'assignments of paths',
  write: ({ company, org }) => sql`
    insert into learning_path_assignments (organisation_id, path_id, kind, org_unit_id, group_id,
      include_descendants, due_days)
    select ${org}, ${idOf(company, 'path', g)}, kind,
      case when kind = 'unit'
        then ${idOf(company, 'division', sql`1 + g % ${whole(company.divisions)}`)} end,
      case when kind = 'group'
        then ${idOf(company, 'group', sql`1 + g % ${whole(company.groups)}`)} end,
      kind = 'unit', case when g % 3 > 0 then 90 end
    from (select g, case when g = 1 then 'organisation' when g % 2 = 0 then 'unit'
      else 'group' end as kind from ${upTo(company.paths)}) a`,
};

const pathDays: Section = {
  name: 'days of the paths',
  write: ({ org, today }) => sql`
    update learning_path_learners l
    set assigned_at = ${today} - ${share('on path', sql`l.user_id || '.' || l.path_id`)} * ${days(GIVEN_DAYS)},
      due_at = case when l.due_at is not null
        then ${today} - ${share('on path', sql`l.user_id || '.' || l.path_id`)} * ${days(GIVEN_DAYS)} + ${days(90)} end
    where l.organisation_id = ${org}`,
};

// What a rule or a path gave has the time of this transaction. Nobody gave it all in one moment.
const givenSince: Section = {
  name: 'days of what was given',
  write: ({ org, today }) => sql`
    update enrolments e set created_at = ${between(sql`u.created_at`, today, 'rule', sql`e.user_id`)}
    from users u
    where u.id = e.user_id and e.organisation_id = ${org} and e.created_at = now()`,
};

export const GIVEN: readonly Section[] = [
  rules,
  rulesSince,
  paths,
  pathCourses,
  assignments,
  pathDays,
  givenSince,
];
