import { sql, type SQL } from 'drizzle-orm';
import { isAccepted, isNewestAnswer, scoreOf } from '../hand-ins/answer.js';
import { markedLesson } from './marked.js';

/** The kinds of lesson that can report a score. */
export const SCORED_KINDS = sql.raw(`('scorm', 'cmi5', 'lti', 'questions', 'assignment')`);

// Text that `json` keeps and nothing can read out of it again. Such a record has no score.
const READABLE = sql.raw(`run.record::text !~* '\\\\u(0000|d[89a-f])'`);

const scaled = sql`coalesce((score->>'scaled')::float8, case
  when (score->>'max')::float8 > (score->>'min')::float8
    and (score->>'raw')::float8 between (score->>'min')::float8 and (score->>'max')::float8
  then ((score->>'raw')::float8 - (score->>'min')::float8)
    / ((score->>'max')::float8 - (score->>'min')::float8) end)`;

const ofScorm = (attempt: SQL): SQL => sql`(select run.score_scaled from scorm_attempts run
  where run.attempt_id = ${attempt}.id
    and (${attempt}.completed_at is not null or run.success in ('passed', 'failed')))`;

// As `summariseCmi5Au` reads it: the score of the passed statement, else of the latest failed one.
const ofCmi5 = (attempt: SQL): SQL => sql`(select ${scaled}
  from (select case when ${READABLE} then run.record->'aus'->0 end as unit
    from cmi5_registrations run where run.attempt_id = ${attempt}.id) played
  cross join lateral (select case when json_typeof(unit->'passed') = 'object'
    then unit->'passed'->'score' else unit->'failed'->'score' end as score) said)`;

const ofTool = (item: SQL, attempt: SQL): SQL => sql`(
  select result.score_given / result.score_maximum
  from lti_results result join lti_line_items line on line.id = result.line_item_id
  where result.attempt_id = ${attempt}.id and line.item_id = ${item}.id
    and line.tool_id = ${item}.lti_tool_id and result.grading_progress = 'FullyGraded')`;

// The best try. It only goes up, so what it opens does not close again.
const ofQuestions = (attempt: SQL): SQL => sql`(select max(t.score) / 100.0
  from question_tries t where t.attempt_id = ${attempt}.id)`;

// Work that was sent back can still get another score.
const ofWork = (attempt: SQL): SQL => sql`(select ${scoreOf} / 100.0 from hand_ins
  where hand_ins.attempt_id = ${attempt}.id and ${isNewestAnswer(sql`${attempt}.id`)}
    and ${isAccepted(sql`${attempt}.id`)})`;

// What a trainer made of it since, in percent. Null without one, and once it was taken back.
const ofCorrection = (attempt: SQL): SQL => sql`(select newest.score
  from grade_corrections newest where newest.attempt_id = ${attempt}.id
  order by newest.number desc limit 1)`;

/** From 0 to 1, the score of a finished `attempt` that no content reported. It knows its kind. */
export const givenIn = (attempt: SQL): SQL => sql`case when ${attempt}.kind in ${SCORED_KINDS}
  then coalesce(${ofCorrection(attempt)} / 100.0, case ${attempt}.kind
    when 'questions' then ${ofQuestions(attempt)}
    when 'assignment' then ${ofWork(attempt)} end) end`;

/**
 * The score of a learner in a lesson, as a percent. Null without one, and while it can still change
 * on its own: what reports call final (`reported-scores` in the API) is what counts here.
 */
export const percentOf = (item: SQL, enrolment: SQL): SQL => sql`(
  select coalesce(${ofCorrection(sql`run_of`)}, round((100 * case ${item}.kind when 'scorm' then ${ofScorm(sql`run_of`)}
    when 'cmi5' then ${ofCmi5(sql`run_of`)}
    when 'questions' then ${ofQuestions(sql`run_of`)}
    when 'assignment' then ${ofWork(sql`run_of`)}
    else ${ofTool(item, sql`run_of`)} end)::numeric, 9))
  from attempts run_of where run_of.enrolment_id = ${enrolment}.id and run_of.item_id = ${item}.id)`;

// As `isEarned` in the API: from then on its content opens to look back at, and a second pass is
// refused. A record that cannot be read goes by whether the lesson is done.
const isCmi5Over = (attempt: SQL): SQL => sql`exists (
  select 1 from (select case when ${READABLE} then run.record->'aus'->0 end as unit
    from cmi5_registrations run where run.attempt_id = ${attempt}.id) played
  where case when unit is null then ${attempt}.completed_at is not null
    else json_typeof(unit->'passed') = 'object' or json_typeof(unit->'waived') = 'object'
      or (json_typeof(unit->'completedAt') = 'string'
        and coalesce(unit->>'moveOn', '') not in ('Passed', 'CompletedAndPassed')) end)`;

/**
 * Whether no better score can come: cmi5 content that is passed, or done without one, is never
 * scored again, who passed questions gets no more tries, and accepted work is not handed in again.
 * Then the score asked for is met, however low theirs is, as nobody could ever reach it. So it is
 * for a lesson that was marked as completed for them.
 */
export const isOver = (item: SQL, enrolment: SQL): SQL => sql`(${markedLesson(
  sql`${enrolment}.id`,
  sql`${item}.id`,
)} or exists (
  select 1 from attempts over_of
  where over_of.enrolment_id = ${enrolment}.id and over_of.item_id = ${item}.id
    and case ${item}.kind when 'questions' then over_of.completed_at is not null
      when 'cmi5' then ${isCmi5Over(sql`over_of`)}
      when 'assignment' then ${isAccepted(sql`over_of.id`)} else false end))`;
