import { sql, type SQL } from 'drizzle-orm';
import { PAGE } from '../../sample-data/courses.js';
import { type Section } from './section.js';
import { days, idOf, oneOf, upTo, whole, word } from './values.js';

const g = sql`g`;
const TOPICS = [
  'Safety',
  'Data protection',
  'Feedback',
  'First aid',
  'Selling',
  'Planning',
  'Tools',
];
const CATEGORIES = ['Compliance', 'Skills', 'Skills / Talking', 'Onboarding'];
const MADE_DAYS_AGO = 1001;

/** One in five courses opens one thing of its own. */
const isSingle = (course: SQL): SQL => sql`(${course}) % 5 = 0`;

// One in twelve is not published.
const courses: Section = {
  name: 'courses',
  write: ({ company, org, today }) => sql`
    insert into courses (id, organisation_id, title, category, published, has_modules, kind,
      content_url, completion_rule, created_at, updated_at)
    select ${idOf(company, 'course', g)}, ${org}, ${oneOf(TOPICS, g)} || ' ' || g,
      case when g % 9 > 0 then ${oneOf(CATEGORIES, g)} end, g % 12 <> 11, not single,
      case when single then 'link' end, case when single then ${word(PAGE)} end,
      case when single then 'on_confirm' end, made, made
    from (select g, ${isSingle(g)} as single, ${today} - ${days(MADE_DAYS_AGO)} as made
      from ${upTo(company.courses)}) c`,
};

const modules: Section = {
  name: 'course modules',
  write: ({ company, org }) => sql`
    insert into course_modules (id, organisation_id, course_id, title, position)
    select ${idOf(company, 'module', sql`g || '.' || m`)}, ${org}, ${idOf(company, 'course', g)},
      'Part ' || m, m - 1
    from ${upTo(company.courses)}, generate_series(1, ${whole(company.modulesEach)}) m
    where not ${isSingle(g)}`,
};

const items: Section = {
  name: 'course items',
  write: ({ company, org }) => sql`
    insert into course_items (organisation_id, id, course_id, module_id, title, position, kind,
      content_url, completion_rule)
    select ${org}, ${idOf(company, 'item', sql`g || '.' || m || '.' || i`)},
      ${idOf(company, 'course', g)}, ${idOf(company, 'module', sql`g || '.' || m`)},
      'Lesson ' || m || '.' || i, i - 1, 'link', ${word(PAGE)}, 'on_confirm'
    from ${upTo(company.courses)}, generate_series(1, ${whole(company.modulesEach)}) m,
      generate_series(1, ${whole(company.lessonsEach)}) i
    where not ${isSingle(g)}`,
};

export const COURSES: readonly Section[] = [courses, modules, items];
