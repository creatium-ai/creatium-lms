import { sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { MESSAGE_TABLES } from './message-tables.js';
import { columns, type MovedTable } from './types.js';

/** For rows that hold what a course itself saved, which can be large. */
const LARGE = 20;

/** What people did, and the record of who changed what. */
export const PROGRESS_TABLES: readonly MovedTable[] = [
  {
    table: schema.badgeGoals,
    moves: columns('badge_id organisation_id course_id path_id'),
  },
  {
    table: schema.attempts,
    moves: columns(
      `id organisation_id enrolment_id item_id past_item_id number started_at last_activity_at progress
       time_spent_seconds state completed_at`,
    ),
  },
  {
    table: schema.sessionDates,
    moves: columns(
      `id organisation_id item_id starts_at ends_at time_zone place link in_meeting_room places
       leader revision canceled_at reminded_at created_at`,
    ),
  },
  {
    table: schema.sessionSignUps,
    moves: columns(
      `id organisation_id date_id attempt_id state signed_up_at joined_at mark marked_at
       marked_by lesson_done_at course_done_at`,
    ),
  },
  {
    table: schema.learningEvents,
    moves: columns('id organisation_id user_id course_id item_id kind happened_at'),
  },
  {
    table: schema.lessonMarks,
    moves: columns(
      'id organisation_id enrolment_id item_id reason marked_by marked_at set_aside_at',
    ),
  },
  {
    table: schema.courseCertificates,
    moves: columns(
      `id organisation_id enrolment_id completed_at completed_on expires_on company course recipient
       issued_at withdrawn_at shared`,
    ),
  },
  // As they are: without names, the new LMS shows no more of them than this one.
  {
    table: schema.pollAnswers,
    moves: columns('attempt_id organisation_id option_ids counted_option_ids'),
  },
  {
    table: schema.courseRenewals,
    moves: columns('id organisation_id enrolment_id certificate_id started_at finished_at'),
  },
  {
    table: schema.learnerNotes,
    moves: columns(
      `id organisation_id user_id course_id item_id text at_seconds version created_at updated_at`,
    ),
  },
  { table: schema.surveyAsked, moves: columns('enrolment_id organisation_id outcome') },
  {
    table: schema.surveyAnswers,
    moves: columns('id organisation_id course_id user_id answered_at shown waiting_for answers'),
  },
  {
    table: schema.launchResults,
    moves: columns('launch_id organisation_id attempt_id score recorded_at'),
  },
  {
    table: schema.questionTries,
    moves: columns(
      `id organisation_id attempt_id number questions answers pass_percent score passed started_at
       finished_at`,
    ),
    atATime: LARGE,
  },
  {
    table: schema.collectionEntries,
    moves: columns(
      `id organisation_id attempt_id answers approved_at only_authors own_group own_group_set_id
       created_at updated_at`,
    ),
    atATime: LARGE,
  },
  {
    table: schema.handIns,
    moves: columns(
      `id organisation_id attempt_id number format body handed_in_at decision comment score
       reviewed_at reviewed_by peers_done_at peer_score`,
    ),
    atATime: LARGE,
  },
  {
    table: schema.gradeCorrections,
    moves: columns('id organisation_id attempt_id number score reason corrected_at corrected_by'),
  },
  {
    table: schema.handInFiles,
    moves: columns('id organisation_id attempt_id hand_in_id name content_type bytes created_at'),
    atATime: 2,
  },
  {
    table: schema.peerReviews,
    moves: columns(
      `id organisation_id hand_in_id reviewer_attempt_id given_at answers sent_at taken_away_at
       taken_away_by`,
    ),
  },
  {
    table: schema.scormAttempts,
    moves: columns(
      `attempt_id organisation_id package_id launch_id opened_at base live page applied finished
       seconds_before unreported_seconds success score_raw score_scaled`,
    ),
    atATime: LARGE,
  },
  {
    table: schema.cmi5Registrations,
    moves: columns('id attempt_id organisation_id package_id record created_at'),
    atATime: LARGE,
  },
  {
    table: schema.xapiStatements,
    moves: columns('organisation_id id registration_id statement stored_at'),
  },
  {
    table: schema.xapiDocuments,
    moves: columns('id user_id registration_id document_id content content_type etag updated_at'),
    // Without the launch data: it is about one launch, and the next launch writes it again.
    whose: (organisationId) =>
      sql`user_id in (select id from users where organisation_id = ${organisationId})
        and (registration_id is null or (document_id <> 'LMS.LaunchData' and registration_id in (
          select id from cmi5_registrations where organisation_id = ${organisationId})))`,
    atATime: LARGE,
  },
  {
    table: schema.ltiSubjects,
    moves: columns('tool_id user_id organisation_id subject created_at'),
  },
  {
    table: schema.ltiLineItems,
    moves: columns('id organisation_id tool_id course_id item_id score_maximum created_at'),
  },
  {
    table: schema.ltiResults,
    moves: columns(
      `line_item_id user_id organisation_id attempt_id score_given score_maximum comment
       activity_progress grading_progress scored_at updated_at`,
    ),
  },
  {
    table: schema.ltiEarlierResults,
    moves: columns(
      `attempt_id line_item_id organisation_id score_given score_maximum comment
       activity_progress grading_progress scored_at updated_at`,
    ),
  },
  ...MESSAGE_TABLES,
  {
    table: schema.notifications,
    moves: columns(
      `id organisation_id title message audience audience_name team_id audience_course_id
       course_id send_at sent_at reminder reminded automatic conversation_id`,
    ),
  },
  {
    table: schema.notificationGroups,
    moves: columns('id organisation_id name'),
  },
  {
    table: schema.notificationGroupMembers,
    moves: columns('organisation_id user_id created_at group_id'),
  },
  {
    table: schema.notificationPeople,
    moves: columns('organisation_id user_id created_at notification_id'),
  },
  {
    table: schema.notificationReceipts,
    moves: columns('organisation_id notification_id user_id sent_at opened_at pushed_at'),
  },
  {
    table: schema.calendarEvents,
    moves: columns(
      `id organisation_id title all_day starts_at ends_at time_zone place link note audience
       course_id revision import_uid import_part import_hash created_at updated_at`,
    ),
  },
  {
    table: schema.calendarEventAudience,
    moves: columns('id organisation_id event_id group_id org_unit_id'),
  },
  {
    table: schema.auditEvents,
    moves: columns(
      `id organisation_id actor_id actor_type action target_type target_id details request_id
       via created_at`,
    ),
  },
];
