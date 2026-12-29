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

const OF_ASSISTANTS = startingWith('mcp.', 'course.change_');

/** The kinds of change the log can be filtered by. Every action is in exactly one. */
export const ACTION_GROUPS = {
  people: startingWith('person.'),
  roles: startingWith('role.', 'unit.role_', 'group_role_mapping.'),
  units: startingWith('unit.created', 'unit.updated', 'unit.deleted', 'unit.member_'),
  groups: startingWith('group.'),
  courses: startingWith('course.', 'video_upload.').filter(
    (action) => !OF_ASSISTANTS.includes(action),
  ),
  library: startingWith('library_item.'),
  captions: startingWith('video_captions.'),
  // Learning paths have no pages any more. What was done to them gave people courses.
  enrolment: startingWith('enrolment.', 'enrolment_rule.', 'learning_path.'),
  directory: startingWith('scim_token.'),
  coach: startingWith('ai_coach.'),
  brand: startingWith('brand.'),
  connectors: startingWith('connector.', 'connector_app.'),
  tools: startingWith('lti_'),
  organisation: startingWith('organisation.'),
  email: startingWith('mail_settings.', 'course_emails.', 'reminders.'),
  mcp: OF_ASSISTANTS,
  ai: startingWith('context_policy.', 'ai_provider.', 'creatium.'),
} as const;
export type ActionGroup = keyof typeof ACTION_GROUPS;
export const GROUP_KEYS = [
  'people',
  'roles',
  'units',
  'groups',
  'courses',
  'library',
  'captions',
  'enrolment',
  'directory',
  'coach',
  'brand',
  'connectors',
  'tools',
  'organisation',
  'email',
  'mcp',
  'ai',
] as const satisfies ActionGroup[];

export const GROUP_LABELS: Readonly<Record<ActionGroup, string>> = {
  people: 'People',
  roles: 'Roles',
  units: 'Teams and divisions',
  groups: 'Groups',
  courses: 'Courses',
  library: 'Library',
  captions: 'Video captions',
  enrolment: 'Enrollment',
  directory: 'Directory connections',
  coach: 'AI coach',
  brand: 'Brand',
  connectors: 'Connectors',
  tools: 'Outside tools',
  organisation: 'Organization',
  email: 'Email',
  mcp: 'Claude and ChatGPT',
  ai: 'AI and data',
};
