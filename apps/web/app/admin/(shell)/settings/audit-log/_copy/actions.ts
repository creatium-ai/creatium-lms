import { AuditAction } from '@open-lms/contracts';

/**
 * What was done, for an action newer than this build, which has no sentence for it: null for one
 * that has.
 */
export function newAction(action: string): string | null {
  if (AuditAction.safeParse(action).success) {
    return null;
  }
  const words = action.replaceAll(/[._]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const startingWith = (...prefixes: string[]): AuditAction[] =>
  AuditAction.options.filter((action) => prefixes.some((prefix) => action.startsWith(prefix)));

/** Also `course.group_set_`. */
const IN_COURSE_GROUPS = startingWith('course.group_');
const ON_SESSIONS = startingWith('course.session_date_');
const IN_GLOSSARIES = startingWith('course.term_');
/** What was uploaded into a course, and the files that were made of one. */
const COURSE_FILES = startingWith(
  ...['course.exported', 'course.backup_', 'course_backups.', 'course.scorm_', 'course.cmi5_'],
  ...['course.video_', 'video_upload.'],
);
/** Set on the page of the outside tools, so they are found there. */
const FOR_OTHER_LMS = startingWith('course.shared_with_lms', 'course.lms_sharing_');
/** Filters of their own: the log is asked for 30 actions at most. */
const APART = [
  ...IN_COURSE_GROUPS,
  ...ON_SESSIONS,
  ...IN_GLOSSARIES,
  ...COURSE_FILES,
  ...FOR_OTHER_LMS,
];

/** The kinds of change the log can be filtered by. Every action is in exactly one. */
export const ACTION_GROUPS = {
  people: startingWith('person.'),
  roles: startingWith('role.', 'unit.role_', 'group_role_mapping.'),
  units: startingWith('unit.created', 'unit.updated', 'unit.deleted', 'unit.member_', 'job_role.'),
  groups: startingWith('group.'),
  courses: startingWith('course.').filter((action) => !APART.includes(action)),
  courseFiles: COURSE_FILES,
  courseGroups: IN_COURSE_GROUPS,
  sessions: ON_SESSIONS,
  glossaries: IN_GLOSSARIES,
  library: startingWith('library_item.', 'question.'),
  captions: startingWith('video_captions.'),
  files: startingWith('lesson_file.'),
  enrolment: startingWith('enrolment.'),
  // Learning paths have no pages any more. They gave people courses, as the rules do.
  enrolmentRules: startingWith('enrolment_rule.', 'learning_path.'),
  directory: startingWith('scim_token.'),
  coach: startingWith('ai_coach.'),
  brand: startingWith('brand.'),
  connectors: startingWith('connector.', 'connector_app.', 'meeting_server.'),
  tools: [...startingWith('lti_', 'addon.'), ...FOR_OTHER_LMS],
  webhooks: startingWith('webhook.'),
  organisation: startingWith('organisation.', 'skill.', 'own_field.', 'calendar_event.'),
  policies: startingWith('company_policy.'),
  badges: startingWith('badge.'),
  reports: startingWith('saved_report.'),
  messages: startingWith('messages.'),
  community: startingWith('community.'),
  notifications: startingWith('notification.', 'notification_group.'),
  jobs: startingWith('background_job.'),
  email: startingWith('mail_settings.', 'course_emails.', 'reminders.'),
  mcp: startingWith('mcp.'),
  ai: startingWith('context_policy.', 'ai_provider.', 'creatium.'),
} as const;
export type ActionGroup = keyof typeof ACTION_GROUPS;
export const GROUP_KEYS = [
  'people',
  'roles',
  'units',
  'groups',
  'courses',
  'courseFiles',
  'courseGroups',
  'sessions',
  'glossaries',
  'library',
  'captions',
  'files',
  'enrolment',
  'enrolmentRules',
  'directory',
  'coach',
  'brand',
  'connectors',
  'tools',
  'webhooks',
  'organisation',
  'policies',
  'badges',
  'reports',
  'messages',
  'community',
  'notifications',
  'jobs',
  'email',
  'mcp',
  'ai',
] as const satisfies ActionGroup[];

export const GROUP_LABELS: Readonly<Record<ActionGroup, string>> = {
  people: 'People',
  roles: 'Roles',
  units: 'Teams, divisions, and job titles',
  groups: 'Groups',
  courses: 'Courses',
  courseFiles: 'Course files and uploads',
  courseGroups: 'Groups in courses',
  sessions: 'Classroom sessions',
  glossaries: 'Glossaries',
  library: 'Library',
  captions: 'Video captions',
  files: 'Files for lessons',
  enrolment: 'Enrollment',
  enrolmentRules: 'Enrollment rules',
  directory: 'Directory connections',
  coach: 'AI coach',
  brand: 'Brand',
  connectors: 'Connectors',
  tools: 'Outside tools',
  webhooks: 'Webhooks',
  organisation: 'Organization',
  policies: 'Policies',
  badges: 'Badges',
  reports: 'Saved reports',
  messages: 'Messages',
  community: 'Community',
  notifications: 'Notifications',
  jobs: 'Background jobs',
  email: 'Email',
  mcp: 'Claude and ChatGPT',
  ai: 'AI and data',
};
