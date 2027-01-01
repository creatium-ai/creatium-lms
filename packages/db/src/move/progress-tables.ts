import { sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { columns, type MovedTable } from './types.js';

/** For rows that hold what a course itself saved, which can be large. */
const LARGE = 20;

/** What people did, and the record of who changed what. */
export const PROGRESS_TABLES: readonly MovedTable[] = [
  {
    table: schema.attempts,
    moves: columns(
      `id organisation_id enrolment_id item_id past_item_id number started_at last_activity_at progress
       time_spent_seconds state completed_at`,
    ),
  },
  {
    table: schema.courseCertificates,
    moves: columns(
      `id organisation_id enrolment_id completed_at completed_on expires_on company course recipient
       issued_at withdrawn_at shared`,
    ),
  },
  {
    table: schema.courseRenewals,
    moves: columns('id organisation_id enrolment_id certificate_id started_at finished_at'),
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
  {
    table: schema.messageSettings,
    moves: columns('organisation_id enabled version'),
  },
  {
    table: schema.messageOptOuts,
    moves: columns('user_id organisation_id created_at'),
  },
  {
    table: schema.messageConversations,
    moves: columns(
      `id organisation_id first_user_id second_user_id started_by_first first_read_at
       second_read_at first_blocked_at second_blocked_at last_message_at created_at`,
    ),
  },
  {
    table: schema.messages,
    moves: columns('id organisation_id conversation_id sender_id body created_at deleted_at'),
  },
  {
    table: schema.messageReports,
    moves: columns('id organisation_id message_id reporter_id lines created_at'),
  },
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
    table: schema.auditEvents,
    moves: columns(
      `id organisation_id actor_id actor_type action target_type target_id details request_id
       via created_at`,
    ),
  },
];
