import { COMPANY_SECTIONS } from './company-sections.js';
import { LESSON_SECTIONS } from './lesson-sections.js';
import { PRIOR_SECTIONS } from './prior-sections.js';
import { REPORT_SECTIONS } from './report-sections.js';
import {
  SINCE,
  HOW,
  COURSE,
  DUE,
  PATH,
  CHANGED,
  SERVICE,
  ANSWER,
  type Section,
} from './section.js';
import { SENT_SECTIONS } from './sent-sections.js';

/** The parts of the page, by the names their rows have in the JSON files. */
export const SECTIONS: Readonly<Record<string, Section>> = {
  details: {
    title: 'Details',
    columns: [
      ['display_name', 'Name'],
      ['email', 'Email'],
      ['organization', 'Organization'],
      ['language', 'Language'],
      ['status', 'Status'],
      ['created_at', 'Added'],
      ['deactivated_at', 'Deactivated'],
    ],
  },
  last_activity: { title: 'Last activity', columns: [['last_active_at', 'Last active']] },
  job_role: { title: 'Job role', columns: [['name', 'Job role'], CHANGED] },
  own_fields: {
    title: 'Details your company added',
    columns: [['field', 'Field'], ['value', 'Value'], CHANGED],
  },
  work: {
    title: 'Work',
    columns: [['direct_manager', 'Direct manager'], ['start_date', 'Start date'], CHANGED],
  },
  roles: { title: 'Roles', columns: [['role', 'Role'], ['team', 'Only for team'], HOW, SINCE] },
  teams: { title: 'Teams', columns: [['team', 'Team'], HOW, SINCE] },
  groups: { title: 'Groups', columns: [['group', 'Group'], HOW, SINCE] },
  poll_answers: {
    title: 'Answers in polls',
    columns: [
      ['lesson', 'Lesson'],
      ['question', 'Question'],
      ['picked', 'Answer'],
    ],
  },
  survey_outcomes: {
    title: 'Course survey participation',
    columns: [
      ['enrolment_id', 'Enrollment ID'],
      ['outcome', 'Response'],
    ],
  },
  named_survey_answers: {
    title: 'Survey answers sent with your name',
    columns: [COURSE, ['answered_at', 'Answered']],
  },
  suggested_terms: {
    title: 'Terms you suggested for a course',
    columns: [COURSE, ['term', 'Term'], ['created_at', 'Suggested']],
  },
  ...PRIOR_SECTIONS,
  enrollments: {
    title: 'Enrollments',
    columns: [
      COURSE,
      ['created_at', 'Enrolled'],
      DUE,
      ['completed_at', 'Completed'],
      ['removed_at', 'Removed'],
    ],
  },
  course_groups: {
    title: 'Groups in courses',
    columns: [COURSE, ['group', 'Group'], SINCE],
  },
  course_requests: {
    title: 'Courses asked for',
    columns: [COURSE, ['created_at', 'Asked'], ['waiting_since', 'On the waitlist since']],
  },
  certificates: {
    title: 'Certificates',
    columns: [
      COURSE,
      ['recipient', 'Name on it'],
      ['completed_on', 'Completed'],
      ['expires_on', 'Valid until'],
      ['withdrawn_at', 'Withdrawn'],
    ],
  },
  certificate_renewals: {
    title: 'Certificate renewals',
    columns: [
      ['started_at', 'Started'],
      ['finished_at', 'Finished'],
    ],
  },
  automatic_enrollments: {
    title: 'Automatic enrollments',
    columns: [COURSE, ['because_of', 'For'], ['since', 'Since'], ['ended_at', 'Until']],
  },
  current_course: { title: 'Current course', columns: [COURSE, CHANGED] },
  learning_path_assignments: {
    title: 'Learning paths given to this person',
    columns: [PATH, ['created_at', 'Given'], DUE],
  },
  learning_path_coverage: {
    title: 'Time on learning paths',
    columns: [PATH, ['since', 'Since'], ['ended_at', 'Until']],
  },
  learning_paths: {
    title: 'Learning paths',
    columns: [PATH, ['assigned_at', 'Assigned'], DUE, ['removed_at', 'Removed']],
  },
  ...LESSON_SECTIONS,
  connected_services: {
    title: 'Connected services',
    columns: [
      ['provider', 'Service'],
      ['connected_at', 'Connected'],
      ['last_synced_at', 'Last read'],
      ['coaches_may_use', 'Coaches may use it'],
    ],
  },
  outside_tools: {
    title: 'Outside tools opened',
    columns: [
      ['tool', 'Tool'],
      ['subject', 'Known there as'],
      ['created_at', 'First opened'],
    ],
  },
  consents: { title: 'Consents', columns: [SERVICE, ANSWER, CHANGED] },
  consent_history: {
    title: 'Consent answers',
    columns: [SERVICE, ANSWER, ['by', 'By'], ['recorded_at', 'When']],
  },
  ...COMPANY_SECTIONS,
  ...REPORT_SECTIONS,
  notification_groups: { title: 'Notification groups', columns: [['group', 'Group'], SINCE] },
  notification_people: { title: 'Chosen for notifications', columns: [['created_at', 'Chosen']] },
  notices_off: {
    title: 'Emails and alerts you turned off',
    columns: [
      ['notice', 'About'],
      ['channel', 'Sent by'],
      ['created_at', 'Turned off'],
    ],
  },
  devices: {
    title: 'Phones for alerts',
    columns: [
      ['platform', 'Platform'],
      ['created_at', 'Registered'],
    ],
  },
  notifications: {
    title: 'Notifications',
    columns: [
      ['sent_at', 'Delivered'],
      ['opened_at', 'Opened'],
    ],
  },
  messages: {
    title: 'Messages this person wrote',
    columns: [
      ['created_at', 'Sent'],
      ['body', 'Message'],
      ['deleted_at', 'Deleted'],
    ],
  },
  messages_off: { title: 'Messages turned off', columns: [SINCE] },
  ...SENT_SECTIONS,
  log: {
    title: 'Log',
    columns: [
      ['created_at', 'When'],
      ['action', 'What'],
      ['by', 'By'],
      COURSE,
      ['group', 'Group'],
      ['team', 'Team'],
    ],
  },
};
