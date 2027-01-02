import * as events from './audit-calendar-events.js';
import * as badges from './audit-badges.js';
import * as policies from './audit-company-policies.js';
import { COMMUNITY_DETAILS, COMMUNITY_TARGETS, type CommunityAudit } from './community/audit.js';
import * as reports from './audit-saved-reports.js';
import { MESSAGES_DETAILS, MESSAGES_TARGETS, type MessagesAudit } from './messages/audit.js';
import * as notices from './notifications/audit.js';
import { OWN_FIELDS_DETAILS, OWN_FIELDS_TARGETS, type OwnFieldsAudit } from './audit-own-fields.js';
import { fieldsOf, oneOf } from './audit-roles.js';
import * as webhooks from './audit-webhooks.js';

export const SETUP_FIELDS = ['name', 'signIn', 'people', 'content'] as const;
export const REGISTRATION_PARTS = ['registration', 'approval', 'domains'] as const;
export type RegistrationPart = (typeof REGISTRATION_PARTS)[number];
type SetupChange = { changed: (typeof SETUP_FIELDS)[number][] };

const ON_OFF = ['on', 'off'] as const;
type RequestsChange = { managersAnswer: (typeof ON_OFF)[number] };

/** The id of the account on the sign-in server. */
type Released = { account?: string };
/** The code of the language, such as `es`. */
type LanguageChange = { language: string };
const LANGUAGE = /^[a-z]{2,3}$/;
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Changes to the company, its skills, fields, notifications and webhooks. */
export interface OrganisationAudit
  extends
    OwnFieldsAudit,
    MessagesAudit,
    CommunityAudit,
    notices.NotificationAudit,
    badges.BadgesAudit,
    policies.CompanyPoliciesAudit,
    reports.SavedReportsAudit,
    events.CalendarEventsAudit,
    webhooks.WebhooksAudit {
  'skill.created': Record<string, never>;
  'skill.renamed': Record<string, never>;
  'organisation.created': Record<string, never>;
  'organisation.closed': Record<string, never>;
  'organisation.reopened': Record<string, never>;
  'organisation.renamed': Record<string, never>;
  'organisation.language_changed': LanguageChange;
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
  /** Who may join by themselves, and never the address of anybody who asked. */
  'organisation.registration_changed': { changed: RegistrationPart[] };
  'organisation.registration_declined': Record<string, never>;
  /** They proved a work address of the company and came in by themselves. */
  'person.joined': Record<string, never>;
  'organisation.setup_completed': SetupChange;
  /** Whether direct managers answer course requests, as it is after the change. */
  'organisation.course_requests_changed': RequestsChange;
}

const none = (): Record<string, never> => ({});

export const ORGANISATION_DETAILS = {
  ...OWN_FIELDS_DETAILS,
  ...badges.BADGES_DETAILS,
  ...MESSAGES_DETAILS,
  ...COMMUNITY_DETAILS,
  ...policies.COMPANY_POLICIES_DETAILS,
  ...reports.SAVED_REPORTS_DETAILS,
  ...events.CALENDAR_EVENTS_DETAILS,
  ...notices.details,
  ...webhooks.WEBHOOKS_DETAILS,
  'skill.created': none,
  'skill.renamed': none,
  'organisation.created': none,
  'organisation.closed': none,
  'organisation.reopened': none,
  'organisation.renamed': none,
  'organisation.language_changed': ({ language }: LanguageChange): LanguageChange => {
    if (!LANGUAGE.test(language)) {
      throw new Error('audit: a language is recorded by its code only');
    }
    return { language };
  },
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
  'organisation.registration_changed': fieldsOf(REGISTRATION_PARTS),
  'organisation.registration_declined': none,
  'person.joined': none,
  'organisation.setup_completed': ({ changed }: SetupChange): SetupChange => ({
    changed: changed.map((field) => oneOf(SETUP_FIELDS, field, 'a changed field')),
  }),
  'organisation.course_requests_changed': ({ managersAnswer }: RequestsChange): RequestsChange => ({
    managersAnswer: oneOf(ON_OFF, managersAnswer, 'on or off'),
  }),
};

export const ORGANISATION_TARGETS = {
  ...OWN_FIELDS_TARGETS,
  ...badges.BADGES_TARGETS,
  ...MESSAGES_TARGETS,
  ...COMMUNITY_TARGETS,
  ...policies.COMPANY_POLICIES_TARGETS,
  ...reports.SAVED_REPORTS_TARGETS,
  ...events.CALENDAR_EVENTS_TARGETS,
  ...notices.targets,
  ...webhooks.WEBHOOKS_TARGETS,
  'skill.created': 'skill',
  'skill.renamed': 'skill',
  'organisation.created': 'organisation',
  'organisation.closed': 'organisation',
  'organisation.reopened': 'organisation',
  'organisation.renamed': 'organisation',
  'organisation.language_changed': 'organisation',
  'organisation.move_code_made': 'organisation',
  'organisation.move_connected': 'organisation',
  'organisation.move_paused': 'organisation',
  'organisation.move_finished': 'organisation',
  'organisation.move_canceled': 'organisation',
  'organisation.moved_here': 'organisation',
  'organisation.sign_in_service_set': 'organisation',
  'organisation.sign_in_service_removed': 'organisation',
  'organisation.account_released': 'organisation',
  'organisation.registration_changed': 'organisation',
  'organisation.registration_declined': 'organisation',
  'person.joined': 'person',
  'organisation.setup_completed': 'organisation',
  'organisation.course_requests_changed': 'organisation',
} as const satisfies Record<keyof OrganisationAudit, string>;
