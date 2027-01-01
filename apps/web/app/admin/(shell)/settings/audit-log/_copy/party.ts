import type { AuditParty } from '@open-lms/contracts';
import type { LozengeTone } from '@open-lms/maker-ui';
import { providerLabel } from '../../../../_ui/providers';
import { STATUS_COPY, statusLine } from '../../../people/_copy/people';

type Status = AuditParty['status'];

/** Said when the API gives no name. */
const NAMELESS: Readonly<Record<string, string>> = {
  organisation: 'This organization',
  person: 'A deleted person',
  group: 'A deleted group',
  scim_token: 'A deleted directory connection',
  course: 'A deleted course',
  video: 'A deleted video',
  library_item: 'A deleted library item',
  question: 'A deleted question',
  group_role_mapping: 'A deleted sign-in group rule',
  skill: 'A deleted skill',
  own_field: 'A deleted field',
  company_policy: 'A deleted policy',
  saved_report: 'A deleted report',
  calendar_event: 'A deleted event',
  badge: 'A deleted badge',
  job_role: 'A deleted job title',
  notification: 'A deleted notification',
  notification_group: 'A deleted notification group',
  unit: 'A deleted team or division',
  connector: 'A connector that was removed',
  connector_app: 'A connector that was removed',
  lti_tool: 'A removed outside tool',
  lti_platform_key: 'The signing key for outside tools',
  ai_provider: 'An AI provider whose key was removed',
  learning_path: 'A deleted learning path',
};
/** A directory connection does not have to be given a name. */
interface UnnamedConnection extends AuditParty {
  type: 'scim_token';
  name: null;
}
export const isUnnamedConnection = (party: AuditParty | null): party is UnnamedConnection =>
  party?.type === 'scim_token' && party.name === null && party.status !== 'deleted';
const UNNAMED_CONNECTION = 'A directory connection with no name';
/** Said before the time it was made, which tells one with no name from another. */
export const CONNECTION_MADE = 'Directory connection made';
/** When each directory connection was made, by its id. */
export type ConnectionTimes = Readonly<Record<string, string>>;

const UNKNOWN_PARTY = 'Something this version does not know';
/** A change with no actor: the install itself made it, as the first setup does. */
export const SYSTEM = 'The system';

export const partyName = (party: AuditParty | null): string => {
  if (party === null) {
    return SYSTEM;
  }
  if (isUnnamedConnection(party)) {
    return UNNAMED_CONNECTION;
  }
  const { type, name } = party;
  // The API names these by their provider, such as `hubspot` or `openai`.
  return (
    (name !== null && /^(connector|ai_provider)/.test(type) ? providerLabel(name) : name) ??
    NAMELESS[type] ??
    UNKNOWN_PARTY
  );
};

const KINDS: Readonly<Record<string, string>> = {
  group: 'Group',
  scim_token: 'Directory sync',
  course: 'Course',
  video: 'Video',
  library_item: 'Library item',
  question: 'Question',
  group_role_mapping: 'Sign-in group',
  organisation: 'Organization',
  skill: 'Skill',
  company_policy: 'Policy',
  saved_report: 'Report',
  calendar_event: 'Event',
  badge: 'Badge',
  unit: 'Team or division',
  connector: 'Connector',
  connector_app: 'Connector',
  lti_tool: 'Outside tool',
  ai_provider: 'AI provider',
  learning_path: 'Learning path',
};

/** Says what the party is when it is not a person. */
export const partyKind = (party: AuditParty | null): string | null =>
  party === null || party.name === null ? null : (KINDS[party.type] ?? null);

interface StatusWord {
  label: string;
  tone: LozengeTone;
}
/** How the party stands today. Active, the usual case, goes without saying. */
const STATUS: Readonly<Record<Status, StatusWord | null>> = {
  active: null,
  // Not "Added": beside a name in a record it would read as what happened to them.
  invited: { label: statusLine('invited'), tone: STATUS_COPY.invited.tone },
  deactivated: STATUS_COPY.deactivated,
  removed: { label: 'Removed by directory', tone: 'warning' },
  revoked: { label: 'Disconnected', tone: 'neutral' },
  deleted: { label: 'Deleted', tone: 'neutral' },
  unknown: null,
};
/** A directory removes people only: anything else was removed by an admin. */
const REMOVED: StatusWord = { label: 'Removed', tone: 'neutral' };

export const partyStatus = (party: AuditParty | null): StatusWord | null => {
  if (party === null || (party.name === null && !isUnnamedConnection(party))) {
    return null;
  }
  const { status, type } = party;
  return status === 'removed' && type !== 'person' ? REMOVED : STATUS[status];
};
