import { sql, type SQL } from 'drizzle-orm';
import { type Section } from './section.js';
import { chance, days, share } from './values.js';

const enrolment = sql`e.user_id || '.' || e.course_id`;
const soonAfter = (from: SQL, today: SQL, purpose: string): SQL =>
  sql`least(${today}, ${from} + ${share(purpose, enrolment)} * ${days(40)})`;

// In a hundred enrolments about 75 are opened and 55 completed, none by someone who never came.
const courseAttempts: Section = {
  name: 'course attempts',
  write: ({ org, today }) => sql`
    insert into attempts (organisation_id, enrolment_id, started_at, last_activity_at, progress,
      time_spent_seconds, completed_at)
    select ${org}, e.id, e.started, e.ended,
      case when e.done then 1 else ${share('progress', enrolment)} * 0.9 end,
      60 + floor(${share('spent', enrolment)} * 5000), case when e.done then e.ended end
    from (select e.id, e.user_id, e.course_id, ${chance('done', enrolment, 73)} as done, s.started,
        ${soonAfter(sql`s.started`, today, 'ended')} as ended
      from enrolments e
      join users u on u.id = e.user_id and u.status <> 'invited'
      cross join lateral (
        select ${soonAfter(sql`e.created_at`, today, 'started')} as started) s
      where e.organisation_id = ${org} and ${chance('opened', enrolment, 75)}) e
    order by e.started`,
};

const completions: Section = {
  name: 'completions',
  write: ({ org }) => sql`
    update enrolments e set completed_at = a.completed_at
    from attempts a
    where a.enrolment_id = e.id and a.item_id is null and a.completed_at is not null
      and e.organisation_id = ${org}`,
};

// Lessons are done one after the other: all of them, or as many as the progress says.
const itemAttempts: Section = {
  name: 'lesson attempts',
  write: ({ org }) => sql`
    insert into attempts (organisation_id, enrolment_id, item_id, number, started_at,
      last_activity_at, progress, time_spent_seconds, completed_at)
    select ${org}, a.enrolment_id, i.id, 1 + i.nth, a.started_at, a.last_activity_at,
      case when i.nth <= d.done then 1 else 0.5 end, 300,
      case when i.nth <= d.done then a.last_activity_at end
    from attempts a
    join enrolments e on e.id = a.enrolment_id
    join (select i.id, i.course_id,
        row_number() over (partition by i.course_id order by m.position, i.position)::int as nth,
        count(*) over (partition by i.course_id) as total
      from course_items i join course_modules m on m.id = i.module_id) i on i.course_id = e.course_id
    cross join lateral (select floor(a.progress * i.total) as done) d
    where a.organisation_id = ${org} and a.item_id is null and i.nth <= d.done + 1
    order by a.started_at`,
};

const activity: Section = {
  name: 'learner activity',
  write: ({ org }) => sql`
    insert into learner_activity (user_id, organisation_id, last_active_at)
    select e.user_id, ${org}, max(a.last_activity_at)
    from attempts a join enrolments e on e.id = a.enrolment_id
    where a.organisation_id = ${org} and a.item_id is null group by e.user_id`,
};

export const LEARNING: readonly Section[] = [courseAttempts, completions, itemAttempts, activity];
