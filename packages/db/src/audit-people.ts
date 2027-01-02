import { fieldsOf, id } from './audit-roles.js';

const PERSON_FIELDS = [
  'displayName',
  'email',
  'userName',
  'name',
  'externalId',
  'invite',
  'ownFields',
  'directManager',
  'startDate',
] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];

export interface PersonChange {
  changed: PersonField[];
  /** Which of the company's own fields, by id. Never what is in them. */
  ownFields?: string[];
}

const changedFields = fieldsOf(PERSON_FIELDS);
export const personChange = ({ changed, ownFields }: PersonChange): PersonChange => ({
  ...changedFields({ changed }),
  ...(ownFields && { ownFields: ownFields.map(id) }),
});

/** How many people a file held, as text: every detail of a record is. */
export interface ImportCounts {
  added: string;
  /** Left out when nobody was, as in every record from before a file could change people. */
  updated?: string;
  existing: string;
}

export function count(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value)) {
    throw new Error('audit: expected a count');
  }
  return value;
}

export const importCounts = (given: ImportCounts): ImportCounts => ({
  added: count(given.added),
  ...(given.updated === undefined ? {} : { updated: count(given.updated) }),
  existing: count(given.existing),
});
