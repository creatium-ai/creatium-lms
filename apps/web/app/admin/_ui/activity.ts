import { ROLES, type AuditEvent, type Permission } from '@open-lms/contracts';
import { ROLE_LABELS } from '../_menu/access';
import { actorName, isAutomatic, markOf, pageOf, type ActivityMark } from './activity-view';
import { BRAND_DID } from './brand-words';
import {
  countedPeople,
  MEMBERSHIP_AFTER,
  MEMBERSHIP_DID,
  type AfterName,
} from './membership-words';
import { changedThemselves, OWN_SIGN_IN_DID } from './own-account-words';
import { providerLabel } from './providers';

/** One change as a sentence: who, did what, to whom, and what follows the name. */
export interface ActivityRow {
  id: string;
  /** UTC, as the audit log keeps it. */
  at: string;
  who: string;
  did: string;
  to: string;
  after: string;
  /** The page of `to`, or null when there is none for this reader. */
  href: string | null;
  mark: ActivityMark;
  /** Done by a directory or a sign-in rule, not a person. */
  automatic: boolean;
}

export type ActivityResult = { kind: 'ok'; rows: ActivityRow[] } | { kind: 'failed' };

const DID: Readonly<Record<string, string>> = {
  'mcp.settings_updated': 'changed MCP settings for',
  'context_policy.updated': 'changed what learner data is shared with',
  'person.created': 'added',
  'person.imported': 'imported people from a file to',
  'person.updated': 'changed the details of',
  'person.deactivated': 'turned off the account of',
  'person.reactivated': 'turned on the account of',
  'person.removed': 'removed',
  'person.restored': 'brought back',
  'role.given': 'gave',
  'role.removed': 'removed',
  'unit.created': 'created',
  'unit.updated': 'changed',
  'unit.deleted': 'deleted',
  'unit.member_added': 'added',
  'unit.member_removed': 'removed',
  'unit.role_given': 'gave',
  'unit.role_removed': 'removed',
  'group_role_mapping.created': 'gave',
  'group_role_mapping.updated': 'changed the role of',
  'group_role_mapping.deleted': 'removed the role of',
  'scim_token.created': 'created',
  'scim_token.revoked': 'turned off',
  'organisation.closed': 'closed',
  'organisation.reopened': 'reopened',
  'organisation.setup_completed': 'completed setup for',
  'organisation.renamed': 'changed the name of',
  'organisation.move_code_made': 'made a move code for',
  'organisation.move_connected': 'connected a new server to',
  'organisation.move_paused': 'paused',
  'organisation.move_canceled': 'canceled the move of',
  'organisation.account_released': 'released a sign-in account of',
  'course.created': 'created',
  'course.updated': 'changed',
  'course.published': 'published',
  'course.unpublished': 'unpublished',
  'course.deleted': 'deleted',
  'course.scorm_package_added': 'added a SCORM package to',
  'course.cmi5_package_added': 'added a cmi5 package to',
  'course.modules_changed': 'changed the modules of',
  'library_item.created': 'added',
  'library_item.updated': 'changed',
  'library_item.archived': 'archived',
  'library_item.restored': 'restored',
  ...MEMBERSHIP_DID,
  ...OWN_SIGN_IN_DID,
  'ai_coach.changed': 'changed the AI coach of',
  ...BRAND_DID,
  'connector.connected': 'connected the LMS to',
  'connector.disconnected': 'disconnected the LMS from',
  'connector.own_connected': 'connected their own account at',
  'connector.own_disconnected': 'disconnected their own account at',
  'connector_app.saved': 'let people connect to',
  'connector_app.removed': 'stopped people connecting to',
  'video_upload.started': 'started to upload',
  'video_upload.cancelled': 'cancelled the upload of',
  'video_upload.refused': 'could not upload',
  'course.video_attached': 'added a video file to',
  'course.video_detached': 'removed the video file from',
  'lti_tool.registered': 'added',
  'lti_tool.changed': 'changed',
  'lti_tool.removed': 'removed',
  'lti_key.rotated': 'replaced',
  'ai_provider.saved': 'changed the AI settings for',
  'ai_provider.removed': 'removed the key for',
  'ai_provider.chosen': 'chose the AI provider',
  'learning_path.created': 'created',
  'learning_path.updated': 'changed',
  'learning_path.deleted': 'deleted',
  'learning_path.courses_set': 'changed the courses of',
  'learning_path.assigned': 'assigned',
  'learning_path.assignment_changed': 'changed a due date of',
  'learning_path.unassigned': 'removed an assignment of',
};
// An API newer than this build can record a kind of change it has no words for.
const DID_SOMETHING = 'made a change to';

// Said before a name that does not show what it belongs to.
const KIND: Readonly<Record<string, string>> = {
  group: 'the group',
  group_role_mapping: 'the sign-in group',
  scim_token: 'the directory key',
  unit: 'the team or division',
  video: 'the video',
  lti_tool: 'the outside tool',
  learning_path: 'the learning path',
};

const NAMELESS: Readonly<Record<string, string>> = {
  organisation: 'this organisation',
  person: 'a person',
  group: 'a group',
  group_role_mapping: 'a sign-in group',
  scim_token: 'a directory key',
  unit: 'a team or division',
  video: 'a video',
  course: 'a course',
  library_item: 'an item',
  lti_tool: 'an outside tool',
  lti_platform_key: 'the key that signs launches of outside tools',
  learning_path: 'a learning path',
};
// The sign-in group and the company system are still there when the rule or connection is gone.
const OUTLIVES = new Set(['group_role_mapping', 'connector', 'connector_app']);
// These lines say themselves that it is gone.
const ENDS = new Set([
  'person.removed',
  'unit.deleted',
  'group.deleted',
  'course.deleted',
  'learning_path.deleted',
  'lti_tool.removed',
  'video_upload.cancelled',
  'video_upload.refused',
]);

/** The provider a record is about. The record keeps it after the connector or the key is gone. */
const providerName = ({ provider }: AuditEvent['details']): string | undefined =>
  typeof provider === 'string' ? providerLabel(provider) : undefined;

function roleName(details: AuditEvent['details']): string {
  const role = ROLES.find((known) => known === details.role);
  return role ? `the ${ROLE_LABELS[role]} role` : 'a role';
}

const inTheLibrary = (): string => 'in the library';

// What follows the name: "gave Daniel the Manager role", "removed Daniel from the Manager role".
const AFTER: Readonly<Record<string, AfterName>> = {
  'role.given': (role) => role,
  'role.removed': (role) => `from ${role}`,
  'unit.member_added': () => 'to a team',
  'unit.member_removed': () => 'from a team',
  'unit.role_given': (role) => `${role} in a team`,
  'unit.role_removed': (role) => `from ${role} in a team`,
  ...MEMBERSHIP_AFTER,
  'group_role_mapping.created': (role) => role,
  'library_item.created': () => 'to the library',
  'library_item.updated': inTheLibrary,
  'library_item.archived': inTheLibrary,
  'library_item.restored': inTheLibrary,
};
const ORGANISATION = 'organisation';

function afterName({ action, details, within }: AuditEvent): string {
  const after = Object.hasOwn(AFTER, action) ? AFTER[action] : undefined;
  const text = after ? after(roleName(details), within) : '';
  const forTeam =
    action === 'group_role_mapping.created' && (details.orgUnitId ?? ORGANISATION) !== ORGANISATION;
  return forTeam ? `${text} in a team` : text;
}

// A sign-in group rule that is gone has no name, but its record keeps the group's path.
function knownName({ subject, details }: AuditEvent): string | undefined {
  const { groupPath } = details;
  const path = typeof groupPath === 'string' ? groupPath : groupPath?.join(', ');
  const kept = subject.type === 'group_role_mapping' && path ? path : undefined;
  return providerName(details) ?? subject.name ?? kept;
}

const joined = (...parts: (string | undefined)[]): string => parts.filter(Boolean).join(' ');

function didWhat({ action, subject, details }: AuditEvent, named: boolean): string {
  const did =
    countedPeople(action, details) ??
    (Object.hasOwn(DID, action) ? DID[action] : undefined) ??
    DID_SOMETHING;
  return joined(did, named ? KIND[subject.type] : undefined);
}

const since = ({ action, subject: { type, status } }: AuditEvent): string =>
  status === 'deleted' && !OUTLIVES.has(type) && !ENDS.has(action) ? '(deleted since)' : '';

function subjectOf(event: AuditEvent, name: string | undefined): Pick<ActivityRow, 'to' | 'after'> {
  if (changedThemselves(event)) {
    return { to: 'their own account', after: '' };
  }
  return { to: name ?? NAMELESS[event.subject.type] ?? 'something', after: since(event) };
}

/** An audit record in plain words, with links to what this reader may open. */
export function toActivity(event: AuditEvent, permissions: readonly Permission[]): ActivityRow {
  const { id, at } = event;
  const name = knownName(event);
  const { to, after } = subjectOf(event, name);
  return {
    id,
    at,
    who: actorName(event),
    did: didWhat(event, name !== undefined),
    to,
    after: joined(after, afterName(event)),
    href: pageOf(event.subject, permissions),
    mark: markOf(event.action),
    automatic: isAutomatic(event),
  };
}
