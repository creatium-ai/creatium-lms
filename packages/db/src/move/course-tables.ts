import { sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { columns, type MovedTable } from './types.js';

/** What a page of pictures or documents holds, as each can be large. */
const LARGE = 10;

const PACKAGE_FILE = columns('package_id path_key path size content_type');

/** What people can learn, and who is given it. */
export const COURSE_TABLES: readonly MovedTable[] = [
  {
    // As it is, so courses keep their tool. It refuses to open until its owner adds the new address.
    table: schema.ltiTools,
    moves: columns(
      `id organisation_id name client_id deployment_id login_url redirect_uris jwks_url public_jwk
       target_link_uri deep_link_url custom allowed_fields removed_at created_at updated_at`,
    ),
  },
  {
    table: schema.videos,
    moves: columns(
      `id organisation_id course_id module_id item_id uploaded_by state storage_key file_name
       byte_size part_size content_type codecs duration_seconds created_at expires_at ready_at`,
    ),
    leaves: columns('storage_upload_id replaces'),
    // A course points at its video, and a video at the course it was uploaded for.
    later: columns('course_id'),
    // An upload that is not finished has no file yet. It is started again on the new LMS.
    whose: (organisationId) =>
      sql`videos.organisation_id = ${organisationId} and videos.state = 'ready'`,
  },
  {
    table: schema.videoCaptions,
    moves: columns('video_id organisation_id language vtt updated_at'),
    atATime: LARGE,
    // Only with their video, which may have been let go and be waiting to be removed.
    whose: (organisationId) =>
      sql`video_id in (select id from videos
        where organisation_id = ${organisationId} and state = 'ready')`,
  },
  {
    table: schema.courses,
    moves: columns(
      `id organisation_id title description objectives category published kind content_url
       duration_seconds completion_rule completion_percent launch_target_id lti_tool_id lti_params video_id
       thumbnail_url cover_photo cover_version has_modules in_order grades_enabled modules_revision deleted_at
       deleted_by created_at updated_at`,
    ),
  },
  {
    table: schema.courseCatalogSettings,
    moves: columns(
      `course_id organisation_id enabled ask_first places requests_told_at
       join_code join_code_until join_code_listed`,
    ),
  },
  {
    table: schema.coursePictures,
    moves: columns('course_id organisation_id version content_type bytes updated_at'),
    atATime: LARGE,
  },
  {
    table: schema.courseCertificateSettings,
    moves: columns('course_id organisation_id enabled valid_for_months'),
  },
  {
    table: schema.courseSurveys,
    moves: columns('course_id organisation_id enabled with_names questions updated_at'),
  },
  {
    table: schema.courseAnnouncements,
    moves: columns('id organisation_id course_id title text created_at edited_at'),
  },
  {
    table: schema.courseModules,
    moves: columns(
      `id organisation_id course_id title position hidden opens_at opens_after_days created_at
       updated_at`,
    ),
  },
  {
    table: schema.lessonPictures,
    moves: columns('id organisation_id content_type bytes created_at'),
    atATime: LARGE,
  },
  {
    table: schema.lessonPages,
    moves: columns(
      'id organisation_id doc picture_ids revision course_gone_at created_at updated_at',
    ),
    // The new LMS makes them of `doc` by itself.
    leaves: columns('words'),
    atATime: LARGE,
  },
  {
    table: schema.lessonFiles,
    moves: columns(
      `id organisation_id state file_name byte_size content_type storage_key uploaded_by created_at
       ready_at course_gone_at`,
    ),
    // The new LMS starts its own retention clock and has no requests in flight from the old one.
    leaves: columns('unused_since upload_attempt_id'),
    // One that is still coming in has no file yet. It is uploaded again on the new LMS.
    whose: (organisationId) =>
      sql`lesson_files.organisation_id = ${organisationId} and lesson_files.state = 'ready'`,
  },
  {
    table: schema.lessonPageVersions,
    moves: columns('id organisation_id page_id author_id written_at kept_at doc picture_ids'),
    atATime: LARGE,
  },
  {
    table: schema.libraryItems,
    moves: columns(
      `id organisation_id kind title description content_url duration_seconds completion_rule
       completion_percent launch_target_id lti_tool_id lti_params activity open_in may_record page_id
       file_id
       thumbnail_url added_by archived_at created_at updated_at`,
    ),
  },
  {
    table: schema.courseItems,
    moves: columns(
      `id organisation_id course_id module_id optional hidden opens_at opens_after_days kind title
       description position content_url
       duration_seconds completion_rule completion_percent launch_target_id lti_tool_id lti_params
       activity open_in may_record page_id file_id video_id library_item_id grade_weight removed_at created_at
       updated_at`,
    ),
  },
  {
    table: schema.courseSkills,
    moves: columns('course_id skill_id organisation_id'),
  },
  {
    table: schema.assessmentSkills,
    moves: columns('id organisation_id course_item_id library_item_id skill_id'),
  },
  {
    table: schema.scormPackages,
    moves: columns(
      `id organisation_id course_id item_id library_item_id library_kind version scorm_version title launch_href settings
       may_record lesson_order warnings file_count total_bytes storage_prefix uploaded_by created_at`,
    ),
    atATime: LARGE,
  },
  {
    table: schema.scormPackageFiles,
    moves: PACKAGE_FILE,
    whose: (organisationId) =>
      sql`package_id in (select id from scorm_packages where organisation_id = ${organisationId})`,
  },
  {
    table: schema.cmi5Packages,
    moves: columns(
      `id organisation_id course_id item_id library_item_id library_kind version title structure warnings file_count total_bytes
       storage_prefix uploaded_by created_at`,
    ),
    atATime: LARGE,
  },
  {
    table: schema.cmi5PackageFiles,
    moves: PACKAGE_FILE,
    whose: (organisationId) =>
      sql`package_id in (select id from cmi5_packages where organisation_id = ${organisationId})`,
  },
  {
    table: schema.enrolments,
    moves: columns(
      `id user_id course_id organisation_id completed_at completed_reason completed_day
       completed_by removed_at by_hand due_at ends_at created_at`,
    ),
  },
  {
    table: schema.courseGroups,
    moves: columns('id organisation_id course_id name created_at'),
  },
  {
    table: schema.courseGroupMembers,
    moves: columns('group_id course_id user_id organisation_id created_at'),
  },
  {
    table: schema.courseGroupSets,
    moves: columns('id organisation_id course_id name created_at'),
  },
  {
    table: schema.courseGroupSetGroups,
    moves: columns('set_id group_id course_id organisation_id'),
  },
  {
    table: schema.courseRequests,
    moves: columns('id organisation_id course_id user_id created_at waiting_since'),
  },
  { table: schema.activeCourses, moves: columns('user_id organisation_id course_id updated_at') },
  {
    table: schema.categoryRules,
    moves: columns(
      `id organisation_id category kind group_id org_unit_id include_descendants due_at due_days
       created_at`,
    ),
  },
  {
    table: schema.enrolmentRules,
    moves: columns(
      `id organisation_id course_id kind group_id org_unit_id after_course_id include_descendants
       on_enrolled category_rule_id due_at due_days created_at`,
    ),
  },
  {
    table: schema.enrolmentRuleCoverage,
    moves: columns('rule_id user_id organisation_id since ended_at'),
  },
  {
    table: schema.learningPaths,
    moves: columns('id organisation_id title description created_at updated_at'),
  },
  {
    table: schema.learningPathCourses,
    moves: columns('path_id course_id organisation_id position'),
  },
  {
    table: schema.learningPathAssignments,
    moves: columns(
      `id organisation_id path_id kind user_id group_id org_unit_id include_descendants due_at
       due_days created_at`,
    ),
  },
  {
    table: schema.learningPathCoverage,
    moves: columns('assignment_id user_id organisation_id since ended_at'),
  },
  {
    table: schema.learningPathLearners,
    moves: columns('id organisation_id path_id user_id assigned_at due_at removed_at'),
  },
];
