import { id } from './audit-roles.js';

/** `reason` is what the person who marked wrote: the only free text of a change that is kept. */
type MarkedComplete = { courseId: string; day: string; reason: string };
type MarkRemoved = { courseId: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REASON = 200;

function markedComplete({ courseId, day, reason }: MarkedComplete): MarkedComplete {
  if (!DAY.test(day) || reason === '' || reason.length > MAX_REASON) {
    throw new Error('audit: a mark is recorded with its day and a short reason');
  }
  return { courseId: id(courseId), day, reason };
}

const markRemoved = ({ courseId }: MarkRemoved): MarkRemoved => ({ courseId: id(courseId) });

/** What becomes of a completion after it, on the record of the person. */
export interface CompletionAudit {
  'enrolment.marked_complete': MarkedComplete;
  'enrolment.mark_removed': MarkRemoved;
  /** They began the course again, to renew their certificate. */
  'enrolment.renewed': MarkRemoved;
  /** A trainer corrected their score. What it was and why stays with the score. */
  'enrolment.grade_corrected': MarkRemoved;
}

export const COMPLETION_DETAILS = {
  'enrolment.marked_complete': markedComplete,
  'enrolment.mark_removed': markRemoved,
  'enrolment.renewed': markRemoved,
  'enrolment.grade_corrected': markRemoved,
};

const ON_PERSON = 'person';
export const COMPLETION_TARGETS = {
  'enrolment.marked_complete': ON_PERSON,
  'enrolment.mark_removed': ON_PERSON,
  'enrolment.renewed': ON_PERSON,
  'enrolment.grade_corrected': ON_PERSON,
} as const;
