import * as notices from './notifications/audit.js';
import { OWN_FIELDS_DETAILS, OWN_FIELDS_TARGETS, type OwnFieldsAudit } from './audit-own-fields.js';
import { count } from './audit-people.js';
import { oneOf } from './audit-roles.js';

export const SETUP_FIELDS = ['name', 'signIn', 'people', 'content'] as const;
type DomainJoinChange = { enabled: 'yes' | 'no'; domains: string };
type SetupChange = { changed: (typeof SETUP_FIELDS)[number][] };

/** The id of the account on the sign-in server. */
type Released = { account?: string };
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Changes to the company, its skills, fields and notifications. */
export interface OrganisationAudit extends OwnFieldsAudit, notices.NotificationAudit {
  'skill.created': Record<string, never>;
  'skill.renamed': Record<string, never>;
  'organisation.created': Record<string, never>;
  'organisation.closed': Record<string, never>;
  'organisation.reopened': Record<string, never>;
  'organisation.renamed': Record<string, never>;
  'organisation.move_code_made': Record<string, never>;
  'organisation.move_connected': Record<string, never>;
  'organisation.move_paused': Record<string, never>;
  'organisation.move_finished': Record<string, never>;
  'organisation.move_canceled': Record<string, never>;
  'organisation.moved_here': Record<string, never>;
  /** The operator says which sign-in service opens the company. The record does not name it. */
  'organisation.sign_in_service_set': Record<string, never>;
  'organisation.sign_in_service_removed': Record<string, never>;
  /** The operator let an account of the company's own sign-in service open other LMSs again. */
  'organisation.account_released': Released;
  'organisation.domain_join_changed': DomainJoinChange;
  'organisation.setup_completed': SetupChange;
}

const none = (): Record<string, never> => ({});

export const ORGANISATION_DETAILS = {
  ...OWN_FIELDS_DETAILS,
  ...notices.details,
  'skill.created': none,
  'skill.renamed': none,
  'organisation.created': none,
  'organisation.closed': none,
  'organisation.reopened': none,
  'organisation.renamed': none,
  'organisation.move_code_made': none,
  'organisation.move_connected': none,
  'organisation.move_paused': none,
  'organisation.move_finished': none,
  'organisation.move_canceled': none,
  'organisation.moved_here': none,
  'organisation.sign_in_service_set': none,
  'organisation.sign_in_service_removed': none,
  // Some directories have the user name in the id. That is left out.
  'organisation.account_released': ({ account = '' }: Released): Released =>
    UUID.test(account) ? { account } : {},
  'organisation.domain_join_changed': ({
    enabled,
    domains,
  }: DomainJoinChange): DomainJoinChange => ({
    enabled: oneOf(['yes', 'no'] as const, enabled, 'a switch'),
    domains: count(domains),
  }),
  'organisation.setup_completed': ({ changed }: SetupChange): SetupChange => ({
    changed: changed.map((field) => oneOf(SETUP_FIELDS, field, 'a changed field')),
  }),
};

export const ORGANISATION_TARGETS = {
  ...OWN_FIELDS_TARGETS,
  ...notices.targets,
  'skill.created': 'skill',
  'skill.renamed': 'skill',
  'organisation.created': 'organisation',
  'organisation.closed': 'organisation',
  'organisation.reopened': 'organisation',
  'organisation.renamed': 'organisation',
  'organisation.move_code_made': 'organisation',
  'organisation.move_connected': 'organisation',
  'organisation.move_paused': 'organisation',
  'organisation.move_finished': 'organisation',
  'organisation.move_canceled': 'organisation',
  'organisation.moved_here': 'organisation',
  'organisation.sign_in_service_set': 'organisation',
  'organisation.sign_in_service_removed': 'organisation',
  'organisation.account_released': 'organisation',
  'organisation.domain_join_changed': 'organisation',
  'organisation.setup_completed': 'organisation',
} as const satisfies Record<keyof OrganisationAudit, string>;
