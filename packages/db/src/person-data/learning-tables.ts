import { sql } from 'drizzle-orm';
import { dueAtOfEnrolment } from '../courses/due.js';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanState } from './clean.js';
import { courseTitle, groupName, itemTitle, pathTitle, teamName } from './names.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable, type PersonKey } from './types.js';

const IN_COURSE = [...PLACE, 'course_id'];
const COURSE = { course: courseTitle(sql`course_id`) };
const ofEnrolment = ({ userId }: PersonKey) =>
  sql`enrolment_id in (select e.id from enrolments e where e.user_id = ${userId})`;
export const ofAttempt = ({ userId }: PersonKey) =>
  sql`attempt_id in (select a.id from attempts a join enrolments e on e.id = a.enrolment_id
    where e.user_id = ${userId})`;
/** Somebody else is not given what a person picked in a poll that told them no name is shown. */
const pollAnswersOf = (person: PersonKey) =>
  person.isSelf
    ? ofAttempt(person)
    : sql`${ofAttempt(person)} and attempt_id in (select a.id from attempts a
        join course_items i on i.id = coalesce(a.item_id, a.past_item_id)
        where (i.poll ->> 'withNames')::boolean)`;
const POLL_ITEM = sql`(select coalesce(a.item_id, a.past_item_id) from attempts a
  where a.id = attempt_id)`;
const OF_A_TOOL = columns(
  `attempt_id score_given score_maximum activity_progress grading_progress scored_at updated_at`,
);

/** What a person learns, how far they got and how well. */
export const LEARNING_TABLES: readonly GivenTable[] = [
  {
    table: schema.enrolments,
    time: schema.enrolments.createdAt,
    file: 'learning',
    as: 'enrollments',
    why: 'the courses they are or were enrolled in',
    gives: columns('id completed_at completed_day removed_at by_hand due_at ends_at created_at'),
    // The reason is a note for the staff. The person does not see it anywhere else either.
    leaves: [...IN_COURSE, ...columns('completed_by completed_reason')],
    // The day that counts wherever the LMS shows one, and the day of this person alone.
    reads: { ...COURSE, due_at: dueAtOfEnrolment, own_due_at: sql`due_at` },
    whose: own,
  },
  {
    table: schema.courseCertificates,
    time: schema.courseCertificates.completedAt,
    file: 'learning',
    as: 'certificates',
    why: 'the certificates they earned',
    gives: columns(
      `id completed_on expires_on company course recipient issued_at withdrawn_at shared`,
    ),
    leaves: columns('organisation_id enrolment_id completed_at'),
    whose: ofEnrolment,
  },
  {
    table: schema.pollAnswers,
    time: null,
    file: 'learning',
    as: 'poll_answers',
    why: 'what they picked in polls. A poll without names is only in the file they make themselves',
    gives: columns('attempt_id'),
    leaves: columns('organisation_id option_ids counted_option_ids'),
    reads: {
      lesson: itemTitle(POLL_ITEM),
      question: sql`(select i.poll ->> 'question' from course_items i where i.id = ${POLL_ITEM})`,
      picked: sql`(select jsonb_agg(o.one ->> 'text' order by o.at) from course_items i,
        jsonb_array_elements(i.poll -> 'options') with ordinality as o(one, at)
        where i.id = ${POLL_ITEM} and poll_answers.option_ids ? (o.one ->> 'id'))`,
    },
    whose: pollAnswersOf,
  },
  {
    table: schema.courseRenewals,
    time: schema.courseRenewals.startedAt,
    file: 'learning',
    as: 'certificate_renewals',
    why: 'the times they took a course again to renew a certificate',
    gives: columns('certificate_id started_at finished_at'),
    leaves: columns('id organisation_id enrolment_id'),
    whose: ofEnrolment,
  },
  {
    table: schema.surveyAsked,
    time: null,
    file: 'learning',
    as: 'survey_outcomes',
    why: 'whether they answered or skipped a course survey',
    gives: columns('enrolment_id outcome'),
    leaves: columns('organisation_id'),
    whose: ofEnrolment,
  },
  {
    table: schema.surveyAnswers,
    time: schema.surveyAnswers.answeredAt,
    file: 'learning',
    as: 'named_survey_answers',
    why: 'the answers they sent with their name',
    gives: columns('answered_at answers'),
    leaves: [...IN_COURSE, 'id', 'shown', 'waiting_for'],
    reads: COURSE,
    whose: own,
    large: 10,
  },
  {
    table: schema.enrolmentRuleCoverage,
    time: schema.enrolmentRuleCoverage.since,
    file: 'learning',
    as: 'automatic_enrollments',
    why: 'the rules that enroll them',
    gives: columns('since ended_at'),
    leaves: [...PLACE, 'rule_id'],
    reads: {
      course: sql`(select ${courseTitle(sql`r.course_id`)} from enrolment_rules r where r.id = rule_id)`,
      because_of: sql`(select coalesce(${groupName(sql`r.group_id`)}, ${teamName(sql`r.org_unit_id`)},
        ${courseTitle(sql`r.after_course_id`)}, 'everyone') from enrolment_rules r where r.id = rule_id)`,
    },
    whose: own,
  },
  {
    table: schema.activeCourses,
    time: schema.activeCourses.updatedAt,
    file: 'learning',
    as: 'current_course',
    why: 'the course they chose to go on with',
    gives: columns('updated_at'),
    leaves: IN_COURSE,
    reads: COURSE,
    whose: own,
  },
  {
    table: schema.learningPathAssignments,
    time: schema.learningPathAssignments.createdAt,
    file: 'learning',
    as: 'learning_path_assignments',
    why: 'the learning paths given to them alone',
    gives: columns('due_at due_days created_at'),
    // Empty for a path given to one person.
    leaves: [...PLACE, ...columns('id path_id kind group_id org_unit_id include_descendants')],
    reads: { path: pathTitle(sql`path_id`) },
    whose: own,
  },
  {
    table: schema.learningPathCoverage,
    time: schema.learningPathCoverage.since,
    file: 'learning',
    as: 'learning_path_coverage',
    why: 'since when each learning path is for them',
    gives: columns('since ended_at'),
    leaves: [...PLACE, 'assignment_id'],
    reads: {
      path: sql`(select ${pathTitle(sql`a.path_id`)} from learning_path_assignments a
        where a.id = assignment_id)`,
    },
    whose: own,
  },
  {
    table: schema.learningPathLearners,
    time: schema.learningPathLearners.assignedAt,
    file: 'learning',
    as: 'learning_paths',
    why: 'the learning paths they have or had',
    gives: columns('assigned_at due_at removed_at'),
    leaves: [...PLACE, 'id', 'path_id'],
    reads: { path: pathTitle(sql`path_id`) },
    whose: own,
  },
  {
    table: schema.attempts,
    time: schema.attempts.startedAt,
    file: 'learning',
    as: 'attempts',
    why: 'how far they got, and where they stopped',
    gives: columns(
      `id number started_at last_activity_at progress time_spent_seconds state
       completed_at`,
    ),
    leaves: columns('organisation_id enrolment_id item_id past_item_id'),
    reads: {
      // As it was before a renewal set it aside.
      number: sql`case when number < 0 then -number % 1000000 else number end`,
      enrollment_id: sql`enrolment_id`,
      course: sql`(select ${courseTitle(sql`e.course_id`)} from enrolments e where e.id = enrolment_id)`,
      lesson: itemTitle(sql`coalesce(item_id, past_item_id)`),
    },
    whose: ofEnrolment,
    clean: cleanState,
  },
  {
    table: schema.launchResults,
    time: schema.launchResults.recordedAt,
    file: 'learning',
    as: 'practice_scores',
    why: 'their scores with coaches and roleplays',
    gives: columns('attempt_id score recorded_at'),
    leaves: columns('launch_id organisation_id'),
    whose: ofAttempt,
  },
  {
    table: schema.ltiResults,
    time: schema.ltiResults.scoredAt,
    file: 'learning',
    as: 'outside_tool_scores',
    why: 'their scores in outside tools',
    gives: OF_A_TOOL,
    // Whoever graded wrote the comment, and can have signed it or named others in it.
    leaves: [...PLACE, 'line_item_id', 'comment'],
    whose: own,
  },
  {
    table: schema.ltiEarlierResults,
    time: schema.ltiEarlierResults.scoredAt,
    file: 'learning',
    as: 'earlier_outside_tool_scores',
    why: 'their scores in outside tools from before they renewed a certificate',
    gives: OF_A_TOOL,
    leaves: columns('organisation_id line_item_id comment'),
    whose: ofAttempt,
  },
  {
    table: schema.learnerSkillLevels,
    time: schema.learnerSkillLevels.updatedAt,
    file: 'learning',
    as: 'skill_levels',
    why: 'their skills',
    gives: columns('level source scored_at updated_at'),
    leaves: [...PLACE, 'skill_id'],
    reads: { skill: sql`(select s.name from skills s where s.id = skill_id)` },
    whose: own,
  },
];
