import { type SQL } from 'drizzle-orm';
import { AI_COACH_DETAILS, AI_COACH_TARGETS, type AiCoachAudit } from './audit-ai-coach.js';
import { BRAND_DETAILS, BRAND_TARGETS, type BrandAudit } from './audit-brand.js';
import { CONNECTOR_DETAILS, CONNECTOR_TARGETS, type ConnectorDetails } from './audit-connectors.js';
import * as ai from './audit-ai-provider.js';
import * as creatium from './audit-creatium.js';
import { type ContextPolicyChange, contextPolicyChange } from './audit-context.js';
import * as emails from './audit-course-emails.js';
import { GROUP_DETAILS, GROUP_TARGETS, type GroupAuditDetails } from './audit-groups.js';
import { LTI_DETAILS, LTI_TARGETS, type LtiAuditDetails } from './audit-lti.js';
import { COURSE_DETAILS, COURSE_TARGETS, type CourseAudit } from './audit-courses.js';
import { type ImportCounts, importCounts } from './audit-people.js';
import { mailDetails, type MailDetails } from './audit-mail-settings.js';
import { mcpSettingsChange, type McpSettingsChange } from './audit-mcp.js';
import * as roles from './audit-roles.js';
import { type AuditActor, type ScimActor } from './audit-actor.js';
import { PATH_DETAILS, PATH_TARGETS, type PathAuditDetails } from './audit-learning-paths.js';
import { LIBRARY_DETAILS, LIBRARY_TARGETS, type LibraryAudit } from './audit-library.js';
import * as organisation from './audit-organisation.js';
import * as own from './audit-own.js';
import { UNIT_DETAILS, UNIT_TARGETS, type UnitAuditDetails } from './audit-units.js';
import { VIDEO_DETAILS, VIDEO_TARGETS, type VideoDetails } from './audit-videos.js';
import * as schema from './schema.js';
import { type Database } from './sign-in.js';

// Only a transaction can write a record, so it is saved or undone with the change it describes.
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export { type AuditActor, type ScimActor };
export type { OwnSignInAction } from './audit-own-sign-in.js';
export type { UnitField } from './audit-units.js';

const { mapping, mappingUpdate, oneOf, role, roleName, unitRole } = roles;
const PERSON_FIELDS = ['displayName', 'email', 'userName', 'name', 'externalId', 'invite'] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];
const REACTIVATED_AS = ['active', 'invited'] as const;

// Normally only field names and ids. Deletions can retain names, a renamed category keeps both of
// its names, a course marked as completed keeps the reason given, and mail changes record the server
// and public sender address. Credentials never belong in audit details.
export interface AuditDetails
  extends
    AiCoachAudit,
    BrandAudit,
    ConnectorDetails,
    ai.AiProviderDetails,
    CourseAudit,
    emails.CourseEmailsAudit,
    creatium.CreatiumAudit,
    GroupAuditDetails,
    LibraryAudit,
    LtiAuditDetails,
    organisation.OrganisationAudit,
    own.OwnAudit,
    PathAuditDetails,
    UnitAuditDetails,
    VideoDetails {
  'context_policy.updated': ContextPolicyChange;
  'mail_settings.saved': MailDetails;
  'mail_settings.removed': MailDetails;
  'mcp.settings_updated': McpSettingsChange;
  'scim_token.created': Record<string, never>;
  'scim_token.revoked': Record<string, never>;
  'group_role_mapping.created': roles.MappingDetails;
  'group_role_mapping.updated': roles.MappingUpdate;
  'group_role_mapping.deleted': roles.MappingDetails;
  'person.removed': Record<string, never>;
  'person.restored': Record<string, never>;
  'person.created': Record<string, never>;
  'person.imported': ImportCounts;
  'person.updated': { changed: PersonField[] };
  'person.deactivated': Record<string, never>;
  'person.reactivated': { status: (typeof REACTIVATED_AS)[number] };
  'person.data_exported': Record<string, never>;
  'role.given': roles.RoleDetails;
  'role.removed': roles.RoleDetails;
  // Readers take `role.given` as a role across the organisation.
  'unit.role_given': roles.UnitRoleDetails;
  'unit.role_removed': roles.UnitRoleDetails;
}
export type AuditAction = keyof AuditDetails;

export type AuditEvent = {
  [A in AuditAction]: { action: A; targetId: string; details: AuditDetails[A] };
}[AuditAction];

const fieldsOf =
  <T extends string>(allowed: readonly T[]) =>
  ({ changed }: { changed: T[] }) => ({
    changed: changed.map((field) => oneOf(allowed, field, 'a changed field')),
  });
const none = (): Record<string, never> => ({});

// Details are rebuilt from the fields named here, so nothing else a caller passes is stored.
const DETAILS: { [A in AuditAction]: (given: AuditDetails[A]) => AuditDetails[A] } = {
  'context_policy.updated': contextPolicyChange,
  'mail_settings.saved': mailDetails,
  'mail_settings.removed': mailDetails,
  'mcp.settings_updated': mcpSettingsChange,
  'scim_token.created': none,
  'scim_token.revoked': none,
  'group_role_mapping.created': mapping,
  'group_role_mapping.updated': mappingUpdate,
  'group_role_mapping.deleted': mapping,
  'person.removed': none,
  'person.restored': none,
  'person.created': none,
  'person.imported': importCounts,
  'person.updated': fieldsOf(PERSON_FIELDS),
  'person.deactivated': none,
  'person.reactivated': (given) => ({ status: oneOf(REACTIVATED_AS, given.status, 'a status') }),
  'person.data_exported': none,
  'role.given': role,
  'role.removed': role,
  ...AI_COACH_DETAILS,
  ...BRAND_DETAILS,
  ...LTI_DETAILS,
  'unit.role_given': unitRole,
  'unit.role_removed': unitRole,
  ...COURSE_DETAILS,
  ...emails.COURSE_EMAILS_DETAILS,
  ...GROUP_DETAILS,
  ...LIBRARY_DETAILS,
  ...organisation.ORGANISATION_DETAILS,
  ...own.OWN_DETAILS,
  ...PATH_DETAILS,
  ...VIDEO_DETAILS,
  ...UNIT_DETAILS,
  ...CONNECTOR_DETAILS,
  ...ai.AI_PROVIDER_DETAILS,
  ...creatium.CREATIUM_DETAILS,
};

const MAPPING = 'group_role_mapping';
const TARGET_TYPE: Record<AuditAction, string> = {
  // The coach or roleplay the policy is for.
  'context_policy.updated': 'course',
  'mail_settings.saved': 'organisation',
  'mail_settings.removed': 'organisation',
  'mcp.settings_updated': 'organisation',
  'scim_token.created': 'scim_token',
  'scim_token.revoked': 'scim_token',
  'group_role_mapping.created': MAPPING,
  'group_role_mapping.updated': MAPPING,
  'group_role_mapping.deleted': MAPPING,
  'person.removed': 'person',
  'person.restored': 'person',
  'person.created': 'person',
  'person.imported': 'organisation',
  'person.updated': 'person',
  'person.deactivated': 'person',
  'person.reactivated': 'person',
  'person.data_exported': 'person',
  'role.given': 'person',
  'role.removed': 'person',
  ...AI_COACH_TARGETS,
  ...BRAND_TARGETS,
  ...LTI_TARGETS,
  'unit.role_given': 'person',
  'unit.role_removed': 'person',
  ...COURSE_TARGETS,
  ...emails.COURSE_EMAILS_TARGETS,
  ...GROUP_TARGETS,
  ...LIBRARY_TARGETS,
  ...organisation.ORGANISATION_TARGETS,
  ...own.OWN_TARGETS,
  ...PATH_TARGETS,
  ...VIDEO_TARGETS,
  ...UNIT_TARGETS,
  ...CONNECTOR_TARGETS,
  ...ai.AI_PROVIDER_TARGETS,
  ...creatium.CREATIUM_TARGETS,
};

/** Every action the writer records, and every kind of target, for readers and their tests. */
export const RECORDED_ACTIONS = Object.keys(DETAILS) as AuditAction[];
export const RECORDED_TARGET_TYPES = [...new Set(Object.values(TARGET_TYPE))];

const isAction = (action: string): action is AuditAction => Object.hasOwn(DETAILS, action);

/** Every action's details are names: one, or a list of them. */
export type StoredDetails = Record<string, string | string[]>;

/** A row's stored details, rebuilt by its action's rules; `{}` when they do not fit them. */
export function storedDetails(action: string, stored: unknown): StoredDetails {
  if (!isAction(action) || typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
    return {};
  }
  const shape = DETAILS[action] as (given: unknown) => StoredDetails;
  try {
    // Earlier mapping records kept only the role.
    if (TARGET_TYPE[action] === MAPPING && !('groupPath' in stored) && 'role' in stored) {
      return { role: roleName(stored.role) };
    }
    return shape(stored);
  } catch {
    return {};
  }
}

function auditRow(actor: AuditActor, event: AuditEvent) {
  const shape = DETAILS[event.action] as (given: unknown) => Record<string, unknown>;
  return {
    organisationId: actor.organisationId,
    actorType: actor.type ?? 'person',
    actorId: actor.id,
    requestId: actor.requestId,
    action: event.action,
    targetType: TARGET_TYPE[event.action],
    targetId: event.targetId,
    details: shape(event.details),
  };
}

/** `createdAt` is the start of the transaction, unless something else is given. */
export async function recordAudit(
  tx: Transaction,
  actor: AuditActor,
  event: AuditEvent | AuditEvent[],
  createdAt?: SQL<Date>,
): Promise<void> {
  const events = Array.isArray(event) ? event : [event];
  // A mapping can have thousands of holders. Keep each insert below Postgres's parameter limit.
  const batch = 1000;
  for (let i = 0; i < events.length; i += batch) {
    const rows = events
      .slice(i, i + batch)
      .map((item) => ({ ...auditRow(actor, item), createdAt }));
    await tx.insert(schema.auditEvents).values(rows);
  }
}
