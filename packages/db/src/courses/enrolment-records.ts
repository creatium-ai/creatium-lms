import { type AuditEvent } from '../audit.js';
import { type EnrolmentRow } from './enrolments.js';

type OfPerson = Pick<EnrolmentRow, 'courseId' | 'userId' | 'dueAt' | 'endsAt'>;

const kindOf = (dueAt: Date | null): 'none' | 'fixed' => (dueAt === null ? 'none' : 'fixed');
const dayOf = (at: Date | null): string => at?.toISOString().slice(0, 10) ?? 'none';

/** The records of an enrolment by hand, whether it was made on a page or by a file. */
export const addedRecord = (
  { courseId, userId, dueAt }: OfPerson,
  givenBy?: 'list',
): AuditEvent => ({
  action: 'enrolment.added',
  targetId: userId,
  details: { courseId, ...(dueAt ? { due: kindOf(dueAt) } : {}), ...(givenBy && { givenBy }) },
});

export const dueRecord = ({ courseId, userId, dueAt }: OfPerson): AuditEvent => ({
  action: 'enrolment.due_changed',
  targetId: userId,
  details: { courseId, due: kindOf(dueAt) },
});

export const endRecord = (
  { courseId, userId, endsAt }: OfPerson,
  from: Date | null,
): AuditEvent => ({
  action: 'enrolment.end_changed',
  targetId: userId,
  details: { courseId, from: dayOf(from), to: dayOf(endsAt) },
});
