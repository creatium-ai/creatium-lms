import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { courseTitle, groupName, teamName, toolName } from './names.js';
import { type GivenTable, type PersonKey } from './types.js';

export const own = ({ userId }: PersonKey) => sql`user_id = ${userId}`;
export const ofAttempt = ({ userId }: PersonKey) =>
  sql`attempt_id in (select a.id from attempts a join enrolments e on e.id = a.enrolment_id
    where e.user_id = ${userId})`;
export const PLACE = columns('organisation_id user_id');

/** Who a person is in the company, and what they connected and agreed to. */
export const PERSON_TABLES: readonly GivenTable[] = [
  {
    table: schema.users,
    time: schema.users.createdAt,
    file: 'person',
    as: 'details',
    why: 'who they are',
    gives: columns(
      `id email display_name status deactivated_at source source_id scim_user_name scim_name
       scim_deleted_at created_at updated_at`,
    ),
    // The id of their sign-in account, and when it was tied to them.
    leaves: columns('organisation_id external_id linked_at'),
    reads: {
      organization: sql`(select o.name from organisations o where o.id = users.organisation_id)`,
    },
    whose: ({ userId }) => sql`users.id = ${userId}`,
  },
  {
    table: schema.learnerActivity,
    time: schema.learnerActivity.lastActiveAt,
    file: 'person',
    as: 'last_activity',
    why: 'when they last learned',
    gives: columns('last_active_at'),
    leaves: PLACE,
    whose: own,
  },
  {
    table: schema.learnerProfiles,
    time: schema.learnerProfiles.createdAt,
    file: 'person',
    as: 'job_role',
    why: 'the job they have',
    gives: columns('created_at updated_at'),
    leaves: [...PLACE, 'job_role_id'],
    reads: { name: sql`(select j.name from job_roles j where j.id = job_role_id)` },
    whose: own,
  },
  {
    table: schema.personFieldValues,
    time: schema.personFieldValues.updatedAt,
    file: 'person',
    as: 'own_fields',
    why: 'what the company keeps about them in fields of its own',
    gives: columns('updated_at'),
    leaves: [
      ...PLACE,
      ...columns('field_id about kind is_unique text_value number_value date_value option_id'),
    ],
    // Every field, also one that managers do not see: it is about the person.
    reads: {
      field: sql`(select f.name from own_fields f where f.id = field_id)`,
      value: sql`coalesce(text_value, trim_scale(number_value)::text, date_value::text,
        (select o.name from own_field_options o where o.id = option_id))`,
    },
    whose: own,
  },
  {
    table: schema.workDetails,
    time: schema.workDetails.updatedAt,
    file: 'person',
    as: 'work',
    why: 'whether they have a direct manager, and since when they work here',
    gives: columns('start_date updated_at'),
    leaves: [...PLACE, 'direct_manager_id'],
    reads: {
      // The file names nobody else, so it says only that there is one.
      direct_manager: sql`case when direct_manager_id is not null then 'a colleague' end`,
    },
    whose: own,
  },
  {
    table: schema.roleAssignments,
    time: schema.roleAssignments.createdAt,
    file: 'person',
    as: 'roles',
    why: 'what they may do here',
    gives: columns('role source created_at signed_in_at'),
    leaves: [...PLACE, 'id', 'org_unit_id'],
    // A role from a sign-in group keeps the id of the rule that gave it.
    reads: { source: sql`split_part(source, ':', 1)`, team: teamName(sql`org_unit_id`) },
    whose: own,
  },
  {
    table: schema.orgUnitMembers,
    time: schema.orgUnitMembers.createdAt,
    file: 'person',
    as: 'teams',
    why: 'the teams they are in',
    gives: columns('source created_at'),
    leaves: [...PLACE, 'org_unit_id'],
    reads: { team: teamName(sql`org_unit_id`) },
    whose: own,
  },
  {
    table: schema.groupMembers,
    time: schema.groupMembers.createdAt,
    file: 'person',
    as: 'groups',
    why: 'the groups they are in',
    gives: columns('source created_at'),
    leaves: [...PLACE, 'group_id', 'source_id'],
    reads: { group: groupName(sql`group_id`) },
    whose: own,
  },
  {
    table: schema.connectorConnections,
    time: schema.connectorConnections.connectedAt,
    file: 'services',
    as: 'connected_services',
    why: 'the services they connected, by name only',
    gives: columns('provider connected_at last_synced_at coaches_may_use'),
    leaves: [
      ...PLACE,
      ...columns(
        `id sealed_key sealed_with problem next_sync_at sync_claim ready_made_client_id
         app_missing_since`,
      ),
    ],
    whose: own,
  },
  {
    table: schema.ltiSubjects,
    time: schema.ltiSubjects.createdAt,
    file: 'services',
    as: 'outside_tools',
    why: 'the outside tools they opened, and the made-up id each tool knows them by',
    gives: columns('subject created_at'),
    leaves: [...PLACE, 'tool_id'],
    reads: { tool: toolName(sql`tool_id`) },
    whose: own,
  },
  {
    table: schema.consents,
    time: schema.consents.updatedAt,
    file: 'services',
    as: 'consents',
    why: 'what they agreed to',
    gives: columns('source granted updated_at'),
    leaves: PLACE,
    whose: own,
  },
  {
    table: schema.consentEvents,
    time: schema.consentEvents.recordedAt,
    file: 'services',
    as: 'consent_history',
    why: 'every answer they gave',
    gives: columns('source granted notice_version recorded_at'),
    leaves: [...PLACE, 'id', 'actor_id'],
    // Nobody is kept as having recorded what the person answered themselves.
    reads: {
      by: sql`case when coalesce(actor_id, user_id) = user_id then 'the person' else 'an admin' end`,
    },
    whose: own,
  },
  {
    table: schema.companyPolicyAcceptances,
    time: schema.companyPolicyAcceptances.acceptedAt,
    file: 'person',
    as: 'accepted_policies',
    why: 'the policies of the company they accepted',
    gives: columns('version accepted_at'),
    leaves: [...PLACE, 'policy_id'],
    // By the name it had when they read it.
    reads: {
      policy: sql`(select v.title from company_policy_versions v
        where v.policy_id = company_policy_acceptances.policy_id
          and v.version = company_policy_acceptances.version)`,
    },
    whose: own,
  },
  {
    table: schema.mailQueue,
    time: schema.mailQueue.createdAt,
    file: 'person',
    as: 'emails',
    why: 'emails the LMS sends them by itself',
    gives: columns('kind state created_at ended_at'),
    leaves: columns(
      `id organisation_id user_id course_id key held send_at tries refusals give_up_at claim
       last_delivery failure`,
    ),
    reads: { course: courseTitle(sql`course_id`) },
    whose: own,
  },
  {
    table: schema.webhookSubjects,
    time: schema.webhookSubjects.createdAt,
    file: 'services',
    as: 'webhook_ids',
    why: 'the made-up ids other systems of the company know them by',
    gives: columns('subject created_at'),
    leaves: [...PLACE, 'webhook_id'],
    whose: own,
  },
  {
    table: schema.webhookDeliveries,
    time: schema.webhookDeliveries.createdAt,
    file: 'services',
    as: 'webhooks',
    why: 'what another system of the company was told, with an id for the person',
    gives: columns('event course_title state happened_at created_at ended_at'),
    leaves: columns(
      `id organisation_id webhook_id user_id course_id certificate_id tries send_at http_status
       failure`,
    ),
    whose: own,
  },
];
