import { id } from './audit-roles.js';

/** Whose entry it was is the target. What was written in it is never in the record. */
type EntryOf = { courseId: string; itemId: string };

const entryOf = ({ courseId, itemId }: EntryOf): EntryOf => ({
  courseId: id(courseId),
  itemId: id(itemId),
});

/** What somebody who manages courses did with another person's entry in a collection. */
export interface EntryAudit {
  'enrolment.entry_approved': EntryOf;
  'enrolment.entry_removed': EntryOf;
}

export const ENTRY_DETAILS = {
  'enrolment.entry_approved': entryOf,
  'enrolment.entry_removed': entryOf,
};

export const ENTRY_TARGETS = {
  'enrolment.entry_approved': 'person',
  'enrolment.entry_removed': 'person',
} as const;
