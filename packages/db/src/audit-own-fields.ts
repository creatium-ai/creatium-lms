import { type Deleted, deleted } from './audit-names.js';
import { count } from './audit-people.js';
import { fieldsOf } from './audit-roles.js';

const PARTS = ['name', 'managersSee', 'isUnique', 'options'] as const;
export type OwnFieldPart = (typeof PARTS)[number];

/** How many people lost what they had in it. Left out for nobody, and never who. */
interface Lost {
  people?: string;
}
const lost = ({ people }: Lost): Lost => (people === undefined ? {} : { people: count(people) });
const changedParts = fieldsOf(PARTS);

/** Which fields a company has. A record says which part changed, never what the field is about. */
export interface OwnFieldsAudit {
  'own_field.created': Record<string, never>;
  'own_field.updated': Lost & { changed: OwnFieldPart[] };
  'own_field.deleted': Lost & Deleted;
  'own_field.reordered': Record<string, never>;
}

const none = (): Record<string, never> => ({});

export const OWN_FIELDS_DETAILS = {
  'own_field.created': none,
  'own_field.updated': (given: OwnFieldsAudit['own_field.updated']) => ({
    ...changedParts(given),
    ...lost(given),
  }),
  'own_field.deleted': (given: OwnFieldsAudit['own_field.deleted']) => ({
    ...deleted(given),
    ...lost(given),
  }),
  'own_field.reordered': none,
};

export const OWN_FIELDS_TARGETS = {
  'own_field.created': 'own_field',
  'own_field.updated': 'own_field',
  'own_field.deleted': 'own_field',
  // It is about all of them.
  'own_field.reordered': 'organisation',
};
