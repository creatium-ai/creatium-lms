import { sql, type SQL } from 'drizzle-orm';

const INTO = sql`insert into learning_events
  (organisation_id, user_id, course_id, item_id, kind, happened_at)`;

// Steps of one statement happen at one moment. A microsecond apart they still list in the order in
// which they follow from one another.
const LATER = sql`interval '1 microsecond'`;

/** The course is completed for the first time. Goes after `first_completion`. */
export const KEEP_COMPLETION: SQL = sql`kept_completion as (
  ${INTO}
  select e.organisation_id, e.user_id, e.course_id, null::uuid, 'course_completed',
    now() + 2 * ${LATER}
  from first_completion join enrolments e on e.id = first_completion.id
)`;

/** People finish a lesson because its author asks for less of it. Goes after `settled`. */
export const KEEP_SETTLED: SQL = sql`
  ${INTO}
  select e.organisation_id, e.user_id, e.course_id, settled.item_id, 'lesson_completed',
    now() + ${LATER}
  from settled join enrolments e on e.id = settled.enrolment_id
  where settled.completed_at is not null`;

/**
 * What one statement on an attempt says the person did: they started, they came back on a later day
 * (UTC), or they finished a lesson. Goes after `changed` and `learner_of_change`. `earlier` is the
 * row as it was before, so the many reports that say nothing new write nothing here.
 */
export const KEEP_STEPS: SQL = sql`kept_steps as (
  ${INTO}
  select l.organisation_id, l.user_id, l.course_id, changed.item_id, step.kind,
    now() + step.later * ${LATER}
  from changed
  cross join learner_of_change l
  left join attempts earlier on earlier.id = changed."id"::uuid
  cross join lateral (values
    ('started', 0, changed.is_new and earlier.id is null),
    ('continued', 0,
      (earlier.last_activity_at at time zone 'UTC')::date
        < (changed.last_activity_at at time zone 'UTC')::date
      and (changed.completed_at is null or earlier.completed_at is not null)),
    ('lesson_completed', 1,
      changed.item_id is not null and changed.completed_at is not null
        and earlier.completed_at is null)
  ) as step(kind, later, happens)
  where step.happens
)`;
