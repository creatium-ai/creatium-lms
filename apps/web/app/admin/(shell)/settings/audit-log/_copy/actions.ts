import { AuditAction } from '@open-lms/contracts';

/** What was done, as the log says it. An action added to the contract fails type-check here. */
const ACTIONS: Readonly<Record<AuditAction, string>> = {
  'mcp.settings_updated': 'Changed MCP settings',
  'mail_settings.saved': 'Changed the mail server',
  'mail_settings.removed': 'Removed the mail server',
  'ai_provider.saved': 'Changed an AI provider',
  'ai_provider.removed': 'Removed the key of an AI provider',
  'ai_provider.chosen': 'Chose the AI provider to use',
  'context_policy.updated': 'Changed what a coach or roleplay may read',
  'person.created': 'Added a person',
  'person.imported': 'Imported people from a file',
  'person.updated': 'Changed a person',
  'person.deactivated': 'Deactivated a person',
  'person.reactivated': 'Reactivated a person',
  'person.password_created': 'Created a password',
  'person.password_changed': 'Changed a password',
  'person.two_step_on': 'Turned on two-step sign-in',
  'person.two_step_off': 'Turned off two-step sign-in',
  'person.removed': 'Removed a person',
  'person.restored': 'Restored a person',
  'role.given': 'Gave a role',
  'role.removed': 'Removed a role',
  'unit.role_given': 'Gave a role in a team or division',
  'unit.role_removed': 'Removed a role in a team or division',
  'unit.created': 'Created a team or division',
  'unit.updated': 'Changed a team or division',
  'unit.deleted': 'Deleted a team or division',
  'unit.member_added': 'Added a person to a team or division',
  'unit.member_removed': 'Removed a person from a team or division',
  'group_role_mapping.created': 'Gave a role to a sign-in group',
  'group_role_mapping.updated': 'Changed the role of a sign-in group',
  'group_role_mapping.deleted': 'Removed the role of a sign-in group',
  'group.created': 'Added a group',
  'group.updated': 'Changed a group',
  'group.deleted': 'Deleted a group',
  'group.members_added': 'Added people to a group',
  'group.members_removed': 'Removed people from a group',
  'group.person_added': 'Added a person to a group',
  'group.person_removed': 'Removed a person from a group',
  'course.created': 'Created a course',
  'course.updated': 'Changed a course',
  'course.published': 'Published a course',
  'course.unpublished': 'Unpublished a course',
  'course.deleted': 'Deleted a course',
  'course.scorm_package_added': 'Added a SCORM package to a course',
  'course.cmi5_package_added': 'Added a cmi5 package to a course',
  'course.video_attached': 'Added a video file to a course',
  'course.video_detached': 'Removed the video file from a course',
  'video_upload.started': 'Started to upload a video',
  'video_upload.cancelled': 'Cancelled the upload of a video',
  'video_upload.refused': 'Could not upload a video',
  'course.modules_changed': 'Changed the modules of a course',
  'enrolment.added': 'Enrolled a person in a course',
  'enrolment.removed': 'Took back an enrollment',
  'enrolment.due_changed': 'Changed the due date of a person in a course',
  'enrolment_rule.created': 'Added an enrolment rule',
  'enrolment_rule.deleted': 'Deleted an enrolment rule',
  'enrolment_rule.due_changed': 'Changed the due date of an enrolment rule',
  'learning_path.created': 'Created a learning path',
  'learning_path.updated': 'Changed a learning path',
  'learning_path.deleted': 'Deleted a learning path',
  'learning_path.courses_set': 'Changed the courses of a learning path',
  'learning_path.assigned': 'Assigned a learning path',
  'learning_path.assignment_changed': 'Changed a due date of a learning path',
  'learning_path.unassigned': 'Removed an assignment of a learning path',
  'library_item.created': 'Added an item to the library',
  'library_item.updated': 'Changed an item in the library',
  'library_item.archived': 'Archived an item in the library',
  'library_item.restored': 'Restored an item in the library',
  'scim_token.created': 'Connected a directory',
  'scim_token.revoked': 'Disconnected a directory',
  'ai_coach.changed': 'Changed the AI coach',
  'brand.look_changed': 'Changed the brand colors',
  'brand.logo_changed': 'Changed the logo',
  'brand.logo_removed': 'Removed the logo',
  'brand.background_changed': 'Changed the background picture',
  'brand.background_removed': 'Removed the background picture',
  'brand.sign_in_picture_changed': 'Changed the sign-in picture',
  'brand.sign_in_picture_removed': 'Removed the sign-in picture',
  'brand.admin_home_picture_changed': 'Changed the admin home picture',
  'brand.admin_home_picture_removed': 'Removed the admin home picture',
  'brand.theme_changed': 'Changed the learner theme',
  'connector.connected': 'Connected a company system',
  'connector.disconnected': 'Disconnected a company system',
  'connector.own_connected': 'Connected their own account',
  'connector.own_disconnected': 'Disconnected their own account',
  'connector_app.saved': 'Added or changed a connector for learners',
  'connector_app.removed': 'Removed a connector for learners',
  'lti_tool.registered': 'Added an outside tool',
  'lti_tool.changed': 'Changed an outside tool',
  'lti_tool.removed': 'Removed an outside tool',
  'lti_key.rotated': 'Replaced the signing key for outside tools',
  'organisation.closed': 'Closed the organisation',
  'organisation.reopened': 'Reopened the organisation',
  'organisation.setup_completed': 'Completed organisation setup',
  'organisation.renamed': 'Changed the company name',
  'organisation.move_code_made': 'Made a code to move to another server',
  'organisation.move_connected': 'Connected the new server with the code',
  'organisation.move_paused': 'Paused the company for the move',
  'organisation.move_canceled': 'Canceled the move to another server',
  'organisation.account_released': 'Released a sign-in account of the company',
};

/** The API may record an action this build has never heard of; its own name is spelt out then. */
export function actionLabel(action: string): string {
  const known = AuditAction.safeParse(action);
  if (known.success) {
    return ACTIONS[known.data];
  }
  const words = action.replaceAll(/[._]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The same after a name: "Priya Shah gave a role". */
export function actionSaid(action: string): string {
  const label = actionLabel(action);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

const startingWith = (...prefixes: string[]): AuditAction[] =>
  AuditAction.options.filter((action) => prefixes.some((prefix) => action.startsWith(prefix)));

/** The kinds of change the log can be filtered by. Every action is in exactly one. */
export const ACTION_GROUPS = {
  people: startingWith('person.'),
  roles: startingWith('role.', 'unit.role_', 'group_role_mapping.'),
  units: startingWith('unit.created', 'unit.updated', 'unit.deleted', 'unit.member_'),
  groups: startingWith('group.'),
  courses: startingWith('course.', 'library_item.', 'video_upload.'),
  // Learning paths have no pages any more. What was done to them gave people courses.
  enrolment: startingWith('enrolment.', 'enrolment_rule.', 'learning_path.'),
  directory: startingWith('scim_token.'),
  coach: startingWith('ai_coach.'),
  brand: startingWith('brand.'),
  connectors: startingWith('connector.', 'connector_app.'),
  tools: startingWith('lti_'),
  organisation: startingWith('organisation.'),
  email: startingWith('mail_settings.'),
  mcp: startingWith('mcp.'),
  ai: startingWith('context_policy.', 'ai_provider.'),
} as const;
export type ActionGroup = keyof typeof ACTION_GROUPS;
export const GROUP_KEYS = [
  'people',
  'roles',
  'units',
  'groups',
  'courses',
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
  enrolment: 'Enrollment',
  directory: 'Directory connections',
  coach: 'AI coach',
  brand: 'Brand',
  connectors: 'Connectors',
  tools: 'Outside tools',
  organisation: 'Organisation',
  email: 'Email',
  mcp: 'MCP',
  ai: 'AI and data',
};
