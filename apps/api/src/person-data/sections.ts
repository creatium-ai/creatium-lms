/** A column of the page: the name in the row, and the words above it. */
type Column = readonly [name: string, words: string];

export interface Section {
  title: string;
  /** What the page shows. A section without any says how many there are, and where. */
  columns: readonly Column[];
}

const SINCE: Column = ['created_at', 'Since'];
const HOW: Column = ['source', 'How'];
const COURSE: Column = ['course', 'Course'];
const DUE: Column = ['due_at', 'Due'];
const PATH: Column = ['path', 'Learning path'];
const CHANGED: Column = ['updated_at', 'Last changed'];
const SERVICE: Column = ['source', 'Service'];
const ANSWER: Column = ['granted', 'Agreed'];

/** The parts of the page, by the names their rows have in the JSON files. */
export const SECTIONS: Readonly<Record<string, Section>> = {
  details: {
    title: 'Details',
    columns: [
      ['display_name', 'Name'],
      ['email', 'Email'],
      ['organization', 'Organization'],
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
  roles: { title: 'Roles', columns: [['role', 'Role'], ['team', 'Only for team'], HOW, SINCE] },
  teams: { title: 'Teams', columns: [['team', 'Team'], HOW, SINCE] },
  groups: { title: 'Groups', columns: [['group', 'Group'], HOW, SINCE] },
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
  attempts: {
    title: 'Attempts',
    columns: [
      COURSE,
      ['lesson', 'Lesson'],
      ['number', 'Attempt'],
      ['progress', 'Progress (0 to 1)'],
      ['time_spent_seconds', 'Time spent (seconds)'],
      ['started_at', 'Started'],
      ['completed_at', 'Completed'],
    ],
  },
  practice_scores: {
    title: 'Scores with coaches and roleplays',
    columns: [
      ['score', 'Score (0 to 1)'],
      ['recorded_at', 'Recorded'],
    ],
  },
  assignment_hand_ins: {
    title: 'Work handed in for assignments',
    columns: [
      ['number', 'Version'],
      ['handed_in_at', 'Handed in'],
      ['decision', 'Review'],
      ['score', 'Score (0 to 100)'],
      ['reviewed_at', 'Reviewed'],
    ],
  },
  corrected_scores: {
    title: 'Scores that a trainer corrected',
    columns: [
      ['number', 'Correction'],
      ['score', 'Score (0 to 100)'],
      ['corrected_at', 'Corrected'],
    ],
  },
  outside_tool_scores: {
    title: 'Scores in outside tools',
    columns: [
      ['score_given', 'Score'],
      ['score_maximum', 'Out of'],
      ['scored_at', 'Scored'],
    ],
  },
  earlier_outside_tool_scores: {
    title: 'Scores in outside tools before a renewal',
    columns: [
      ['score_given', 'Score'],
      ['score_maximum', 'Out of'],
      ['scored_at', 'Scored'],
    ],
  },
  skill_levels: {
    title: 'Skill levels',
    columns: [['skill', 'Skill'], ['level', 'Level'], HOW, CHANGED],
  },
  scorm: { title: 'Saved by SCORM lessons', columns: [] },
  cmi5: { title: 'Saved by cmi5 lessons', columns: [] },
  statements: { title: 'Reported by lessons', columns: [] },
  documents: { title: 'Documents saved by lessons', columns: [] },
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
  accepted_policies: {
    title: 'Accepted policies',
    columns: [
      ['policy', 'Policy'],
      ['version', 'Version'],
      ['accepted_at', 'Accepted'],
    ],
  },
  notification_groups: { title: 'Notification groups', columns: [['group', 'Group'], SINCE] },
  notification_people: { title: 'Chosen for notifications', columns: [['created_at', 'Chosen']] },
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
  emails: {
    title: 'Emails the LMS sends by itself',
    columns: [
      ['kind', 'About'],
      COURSE,
      ['state', 'Status'],
      ['created_at', 'Added'],
      ['ended_at', 'Done'],
    ],
  },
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
