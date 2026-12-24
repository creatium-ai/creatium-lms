import { oneOf } from './audit-roles.js';

export const SETUP_FIELDS = ['name', 'signIn', 'people', 'content'] as const;
type SetupChange = { changed: (typeof SETUP_FIELDS)[number][] };

/** What happened to the company itself. Its names are not kept in the record. */
export interface OrganisationAudit {
  'organisation.closed': Record<string, never>;
  'organisation.reopened': Record<string, never>;
  'organisation.renamed': Record<string, never>;
  'organisation.setup_completed': SetupChange;
}

const none = (): Record<string, never> => ({});

export const ORGANISATION_DETAILS = {
  'organisation.closed': none,
  'organisation.reopened': none,
  'organisation.renamed': none,
  'organisation.setup_completed': ({ changed }: SetupChange): SetupChange => ({
    changed: changed.map((field) => oneOf(SETUP_FIELDS, field, 'a changed field')),
  }),
};

export const ORGANISATION_TARGETS = {
  'organisation.closed': 'organisation',
  'organisation.reopened': 'organisation',
  'organisation.renamed': 'organisation',
  'organisation.setup_completed': 'organisation',
} as const satisfies Record<keyof OrganisationAudit, string>;
