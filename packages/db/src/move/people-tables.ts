import { sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { columns, type MovedTable } from './types.js';

const PICTURE = columns('organisation_id version content_type bytes updated_at');

// A parent before what is inside it: the database refuses a unit whose parent it does not know.
const DEPTH = sql`(select max(depth) from org_unit_ancestors where descendant_id = org_units.id)`;

/** The company, its look, its people and how they are put together. */
export const PEOPLE_TABLES: readonly MovedTable[] = [
  {
    table: schema.organisations,
    moves: columns('id name slug ready_courses learner_theme learner_layout language created_at'),
    // The old LMS is closed during a move. The new one must not start closed because of it.
    // Who made it is the id of an account on the old sign-in server.
    // A new host may offer a different desktop app. Its admin must opt in again, and say again
    // who answers course requests. AI keys do not move either, so explaining lessons has to be
    // turned on again.
    leaves: columns(
      'closed_at created_by_subject desktop_app lesson_explanations requests_to_manager',
    ),
    whose: (organisationId) => sql`organisations.id = ${organisationId}`,
  },
  {
    table: schema.organisationSetups,
    moves: columns('organisation_id sign_in people content completed_at version'),
  },
  {
    table: schema.mcpSettings,
    moves: columns('organisation_id enabled chatgpt claude write groups_off version'),
  },
  {
    table: schema.aiCoaches,
    moves: columns(
      `organisation_id is_on remembers name url picture_version picture_type picture_bytes
       updated_at`,
    ),
  },
  {
    table: schema.brandLooks,
    moves: columns('organisation_id main_color accent_color updated_at'),
  },
  { table: schema.brandLogos, moves: PICTURE },
  { table: schema.brandIcons, moves: PICTURE },
  { table: schema.learnerBackgrounds, moves: PICTURE },
  { table: schema.signInPictures, moves: PICTURE },
  { table: schema.adminHomePictures, moves: PICTURE },
  {
    table: schema.users,
    moves: columns(
      `id organisation_id email display_name language status coach_memory_off deactivated_at source
       source_id scim_user_name scim_name scim_deleted_at created_at updated_at`,
    ),
    // The id of an account on the old sign-in server. People get a new account on the new one.
    leaves: columns('external_id linked_at'),
  },
  {
    table: schema.companyPolicies,
    moves: columns(
      `id organisation_id title body url doc must_accept version accept_from revision stopped_at
       created_at updated_at`,
    ),
  },
  {
    table: schema.companyPolicyVersions,
    moves: columns('policy_id version organisation_id title body url doc published_at'),
  },
  {
    table: schema.companyPolicyAcceptances,
    moves: columns('user_id policy_id version organisation_id accepted_at'),
  },
  {
    table: schema.savedReports,
    moves: columns(
      `id organisation_id owner_id name status unit_id group_id course_id fields shared revision
       created_at updated_at`,
    ),
  },
  {
    table: schema.reportSchedules,
    moves: columns('report_id user_id organisation_id every code_roles next_at created_at'),
  },
  {
    table: schema.badges,
    moves: columns('id organisation_id name about shape active revision created_at updated_at'),
  },
  {
    table: schema.badgeAwards,
    moves: columns(
      `id organisation_id badge_id user_id earned_by given_at taken_back_at taken_back_by_admin page_key`,
    ),
  },
  {
    table: schema.mutedNotices,
    moves: columns('organisation_id user_id notice channel created_at'),
  },
  {
    table: schema.learnerActivity,
    moves: columns('user_id organisation_id last_active_at'),
  },
  {
    table: schema.orgUnits,
    moves: columns('id organisation_id parent_id kind name source source_id created_at updated_at'),
    order: [
      { by: DEPTH, type: 'integer' },
      { by: sql`org_units.id`, type: 'uuid' },
    ],
  },
  {
    table: schema.orgUnitMembers,
    moves: columns('org_unit_id user_id organisation_id source created_at'),
  },
  {
    table: schema.roleAssignments,
    moves: columns('id organisation_id user_id role org_unit_id source created_at'),
    // They have not signed in on the new server.
    leaves: columns('signed_in_at'),
  },
  {
    table: schema.groupRoleMappings,
    moves: columns('id organisation_id group_path role org_unit_id created_at'),
  },
  {
    table: schema.groups,
    moves: columns('id organisation_id name description source source_id created_at updated_at'),
  },
  {
    table: schema.groupMembers,
    moves: columns('group_id user_id organisation_id source source_id created_at'),
  },
  {
    table: schema.skills,
    moves: columns('id organisation_id name description created_at updated_at'),
  },
  {
    table: schema.jobRoles,
    moves: columns('id organisation_id name source source_id created_at updated_at'),
  },
  {
    table: schema.ownFields,
    moves: columns(
      `id organisation_id about name kind position is_unique managers_see revision created_at
       updated_at`,
    ),
  },
  {
    table: schema.ownFieldOptions,
    moves: columns('id organisation_id field_id field_kind name position created_at'),
  },
  {
    table: schema.personFieldValues,
    moves: columns(
      `field_id user_id organisation_id about kind is_unique text_value number_value date_value
       option_id updated_at`,
    ),
  },
  {
    table: schema.workDetails,
    moves: columns('user_id organisation_id direct_manager_id start_date updated_at'),
  },
  {
    table: schema.roleSkillTargets,
    moves: columns('organisation_id job_role_id skill_id target_level created_at updated_at'),
  },
  {
    table: schema.learnerProfiles,
    moves: columns('user_id organisation_id job_role_id created_at updated_at'),
  },
  {
    table: schema.learnerSkillLevels,
    moves: columns('organisation_id user_id skill_id level source scored_at updated_at'),
  },
  {
    table: schema.priorLearning,
    moves: columns(
      `id organisation_id user_id title issuer issued_on expires_on link state reason reviewed_by
       reviewed_at revision created_at updated_at`,
    ),
  },
  {
    table: schema.priorLearningFiles,
    moves: columns('prior_learning_id organisation_id user_id content_type bytes created_at'),
    atATime: 2,
  },
  {
    table: schema.skillPlans,
    moves: columns(
      `user_id skill_id organisation_id target_level state offered_by_learner revision created_at
       updated_at`,
    ),
  },
  {
    table: schema.skillPlanEntries,
    moves: columns(
      `user_id skill_id organisation_id number step by_learner by_id target_level level courses note
       created_at`,
    ),
  },
  {
    table: schema.consents,
    moves: columns('organisation_id user_id source granted updated_at'),
  },
  {
    table: schema.consentEvents,
    moves: columns('id organisation_id user_id source granted actor_id notice_version recorded_at'),
  },
  {
    table: schema.contextPolicies,
    moves: columns('organisation_id item_id allowed_fields created_at updated_at'),
  },
];
