import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { ltiTools } from './lti-tools.js';

/**
 * `on_result`: a coach or roleplay runs on its own server, so only what it reports can finish it;
 * questions are finished by the try that passes.
 * `content_reports`: a SCORM or cmi5 package says so itself, through the session it plays in.
 * A `scorm` one with `on_open` is an IMS content package, where nothing ever reports.
 * `tool_reports`: the same as `on_result` for an LTI tool, through the grade service.
 * `on_answer`: a poll, done by an answer to it. Saying "I have finished" does not do it.
 */
export const COMPLETION_RULES = [
  'on_open',
  'on_confirm',
  'watched_share',
  'on_result',
  'content_reports',
  'tool_reports',
  'on_answer',
] as const;

type AddressColumns = Record<
  'kind' | 'contentUrl' | 'thumbnailUrl' | 'launchTargetId',
  AnyPgColumn
>;

const addressChecks = (t: AddressColumns) => [
  check('courses_content_url_http', httpAddress(t.contentUrl)),
  check('courses_thumbnail_url_http', httpAddress(t.thumbnailUrl)),
  check(
    'courses_launch_target_fits_kind',
    sql`(${t.launchTargetId} is not null) = (${t.kind} is not null and ${t.kind} in ('coach', 'roleplay'))`,
  ),
  // It becomes one segment of the launch address, so it holds nothing that could change the path.
  check('courses_launch_target_plain', sql`${t.launchTargetId} ~ '^[A-Za-z0-9_-]{1,128}$'`),
];

/** An LTI course names a tool of its own organisation, and no other kind names one. */
const ltiCourseRules = (t: Record<'kind' | 'ltiToolId' | 'organisationId', AnyPgColumn>) => [
  check(
    'courses_lti_tool_fits_kind',
    sql`coalesce(${t.kind} = 'lti', false) = (${t.ltiToolId} is not null)`,
  ),
  foreignKey({
    name: 'courses_lti_tool_fk',
    columns: [t.ltiToolId, t.organisationId],
    foreignColumns: [ltiTools.id, ltiTools.organisationId],
  }),
  index('courses_lti_tool').on(t.ltiToolId),
];

const isKnownKind = (kind: AnyPgColumn): SQL =>
  sql`${kind} in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'lti')`;

export const httpAddress = (column: AnyPgColumn): SQL =>
  sql`${column} ~ '^https?://' and char_length(${column}) <= 2048`;

type ContentColumns = Record<
  'kind' | 'contentUrl' | 'videoId' | 'durationSeconds' | 'completionRule' | 'completionPercent',
  AnyPgColumn
>;

/** What each kind of course needs, and what it must not have. */
const contentChecks = (t: ContentColumns) => [
  check('courses_kind_known', isKnownKind(t.kind)),
  // Which kinds need an address is said per kind below: an uploaded file or package has none.
  check(
    'courses_content_all_or_none',
    sql`(${t.kind} is null) = (${t.completionRule} is null)
        and (${t.kind} is not null or (${t.contentUrl} is null and ${t.videoId} is null))`,
  ),
  check(
    'courses_rule_fits_kind',
    sql`${t.kind} is null
        or (${t.kind} = 'link' and ${t.completionRule} in ('on_open', 'on_confirm')
          and ${t.contentUrl} is not null and ${t.videoId} is null
          and ${t.durationSeconds} is null and ${t.completionPercent} is null)
        or (${t.kind} = 'video' and ${t.completionRule} = 'watched_share'
          and (${t.contentUrl} is null) <> (${t.videoId} is null)
          and ${t.completionPercent} is not null and ${t.completionPercent} between 1 and 100)
        or (${t.kind} in ('coach', 'roleplay') and ${t.completionRule} = 'on_result'
          and ${t.contentUrl} is not null and ${t.contentUrl} !~ '[?#]' and ${t.videoId} is null
          and ${t.durationSeconds} is null and ${t.completionPercent} is null)
        or ((${t.kind} in ('scorm', 'cmi5') and ${t.completionRule} = 'content_reports'
            or ${t.kind} = 'scorm' and ${t.completionRule} = 'on_open')
          and ${t.contentUrl} is null and ${t.videoId} is null
          and ${t.durationSeconds} is null and ${t.completionPercent} is null)
        or (${t.kind} = 'lti' and ${t.completionRule} = 'tool_reports'
          and ${t.contentUrl} is not null and ${t.videoId} is null
          and ${t.durationSeconds} is null and ${t.completionPercent} is null)`,
  ),
];

const deletionRules = (t: Record<'deletedAt' | 'deletedBy' | 'published', AnyPgColumn>) => [
  index('courses_deleted')
    .on(t.deletedAt)
    .where(sql`${t.deletedAt} is not null`),
  // For the person who goes: the database takes them out of what they deleted.
  index('courses_deleted_by')
    .on(t.deletedBy)
    .where(sql`${t.deletedBy} is not null`),
  // A server from before knows nothing of `deleted_at`: this keeps it from publishing one.
  check('courses_deleted_is_draft', sql`${t.deletedAt} is null or not ${t.published}`),
];

export interface GradeCategoryJson {
  id: string;
  name: string;
  weight: number;
}
/** `from`: the lowest percentage with this name. */
export interface GradeLevelJson {
  name: string;
  from: number;
}

/** How a course gives a grade. What each of its lessons counts is in `course_items`. */
export const gradeColumns = {
  gradesEnabled: boolean('grades_enabled').notNull().default(false),
  /** The least grade that completes the course. Empty: its lessons alone do. */
  gradePassPercent: integer('grade_pass_percent'),
  /** Groups of lessons that count together. `course_items` says which lesson is in which. */
  gradeCategories: jsonb('grade_categories').$type<GradeCategoryJson[]>().notNull().default([]),
  /** Names for grades, the lowest first. They say nothing of anyone's skill levels. */
  gradeLevels: jsonb('grade_levels').$type<GradeLevelJson[]>().notNull().default([]),
};

const gradeChecks = (t: Record<'gradePassPercent', AnyPgColumn>) => [
  check('courses_grade_pass_percent_in_range', sql`${t.gradePassPercent} between 1 and 100`),
];

// Same list as in @open-lms/contracts; a test in the API keeps them equal.
export const OUTLINE_LAYOUTS = ['modules', 'one_module', 'lessons'] as const;

const wordChecks = (t: Record<'category' | 'outlineLayout', AnyPgColumn>) => [
  check('courses_category_length', sql`char_length(${t.category}) between 1 and 60`),
  check(
    'courses_outline_layout_known',
    sql`${t.outlineLayout} in ('modules', 'one_module', 'lessons')`,
  ),
];

type CourseColumns = Parameters<typeof addressChecks>[0] &
  Parameters<typeof contentChecks>[0] &
  Parameters<typeof deletionRules>[0] &
  Parameters<typeof gradeChecks>[0] &
  Parameters<typeof wordChecks>[0] &
  Parameters<typeof ltiCourseRules>[0];

export const courseRules = (t: CourseColumns) => [
  ...contentChecks(t),
  ...addressChecks(t),
  ...ltiCourseRules(t),
  ...deletionRules(t),
  ...gradeChecks(t),
  ...wordChecks(t),
];

type MarkColumns = Record<
  'completedAt' | 'completedReason' | 'completedDay' | 'completedBy',
  AnyPgColumn
>;

/** An enrolment marked as completed by hand has a day and a reason, and is completed. */
export const markRules = (t: MarkColumns) => [
  // For the delete of a person, which looks for the marks they made.
  index('enrolments_completed_by')
    .on(t.completedBy)
    .where(sql`${t.completedBy} is not null`),
  check(
    'enrolments_mark_is_completed',
    sql`${t.completedReason} is null or ${t.completedAt} is not null`,
  ),
  check(
    'enrolments_mark_has_day',
    sql`(${t.completedReason} is null) = (${t.completedDay} is null)`,
  ),
  check(
    'enrolments_mark_has_reason',
    sql`${t.completedBy} is null or ${t.completedReason} is not null`,
  ),
  check('enrolments_reason_length', sql`char_length(${t.completedReason}) between 1 and 200`),
];
